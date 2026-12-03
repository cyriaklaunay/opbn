(function (root) {
  const CHUNK = 1024 * 1024;
  const V2_BLOCK_ID = 0x7109871a;
  const RSA_PKCS1_SHA256 = 0x0103;
  const enc = new TextEncoder();

  function u32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v, true); return b; }
  function u64(v) {
    const b = new Uint8Array(8); const d = new DataView(b.buffer);
    d.setUint32(0, v >>> 0, true); d.setUint32(4, Math.floor(v / 4294967296), true);
    return b;
  }
  function concat(arrs) {
    let n = 0; for (const a of arrs) n += a.length;
    const o = new Uint8Array(n); let p = 0;
    for (const a of arrs) { o.set(a, p); p += a.length; }
    return o;
  }
  function lp(b) { return concat([u32(b.length), b]); }

  const CRC_TABLE = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    CRC_TABLE[n] = c;
  }
  function crc32(u8) {
    let c = -1;
    for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 255] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
  }

  async function readBytes(blob, start, end) {
    return new Uint8Array(await blob.slice(start, end).arrayBuffer());
  }

  function indexOf(hay, needle, from) {
    outer: for (let i = from || 0; i <= hay.length - needle.length; i++) {
      for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
      return i;
    }
    return -1;
  }

  async function sha256(u8) { return new Uint8Array(await crypto.subtle.digest('SHA-256', u8)); }

  function der(tag, content) {
    const n = content.length;
    let len;
    if (n < 0x80) len = [n];
    else if (n < 0x100) len = [0x81, n];
    else if (n < 0x10000) len = [0x82, n >> 8, n & 255];
    else len = [0x83, n >> 16, (n >> 8) & 255, n & 255];
    return concat([new Uint8Array([tag]), new Uint8Array(len), content]);
  }
  const seq = (...xs) => der(0x30, concat(xs));
  const ALG_SHA256_RSA = seq(new Uint8Array([0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0b]), new Uint8Array([0x05, 0x00]));
  const NAME = seq(der(0x31, seq(new Uint8Array([0x06, 0x03, 0x55, 0x04, 0x03]), der(0x0c, enc.encode('OPBN')))));
  function utcTime(d) {
    const p = x => String(x).padStart(2, '0');
    return der(0x17, enc.encode(p(d.getUTCFullYear() % 100) + p(d.getUTCMonth() + 1) + p(d.getUTCDate()) +
      p(d.getUTCHours()) + p(d.getUTCMinutes()) + p(d.getUTCSeconds()) + 'Z'));
  }

  async function makeSigner() {
    const kp = await crypto.subtle.generateKey(
      { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
      false, ['sign']);
    const spki = new Uint8Array(await crypto.subtle.exportKey('spki', kp.publicKey));
    const serial = crypto.getRandomValues(new Uint8Array(8));
    serial[0] = (serial[0] & 0x7f) | 0x01;
    const now = Date.now();
    const tbs = seq(
      der(0xa0, der(0x02, new Uint8Array([2]))),
      der(0x02, serial),
      ALG_SHA256_RSA,
      NAME,
      seq(utcTime(new Date(now - 86400000)), utcTime(new Date(now + 20 * 365 * 86400000))),
      NAME,
      spki);
    const certSig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, tbs));
    const certDer = seq(tbs, ALG_SHA256_RSA, der(0x03, concat([new Uint8Array([0]), certSig])));
    return { privateKey: kp.privateKey, spki, certDer };
  }

  // Patches the config URL inside resources.arsc in place (same length, same offsets),
  // drops the old signing block and writes a fresh APK Signature Scheme v2 block.
  async function patchApk(file, oldUrl, newUrl, onProgress) {
    const progress = onProgress || function () {};
    if (newUrl.length >= oldUrl.length) throw new Error('Nouvelle URL trop longue');
    const replacement = newUrl + '?' + 'x'.repeat(oldUrl.length - newUrl.length - 1);
    const oldB = enc.encode(oldUrl), newB = enc.encode(replacement);

    const size = file.size;
    const tailLen = Math.min(size, 65557);
    const tail = await readBytes(file, size - tailLen, size);
    let e = -1;
    for (let i = tail.length - 22; i >= 0; i--) {
      if (tail[i] === 0x50 && tail[i + 1] === 0x4b && tail[i + 2] === 5 && tail[i + 3] === 6) { e = i; break; }
    }
    if (e < 0) throw new Error("Ce fichier n'est pas une APK valide");
    const eocd = tail.slice(e);
    const ev = new DataView(eocd.buffer);
    const cdSize = ev.getUint32(12, true), cdOff = ev.getUint32(16, true);
    if (cdOff === 0xffffffff) throw new Error('APK ZIP64 non supportee');

    const cd = await readBytes(file, cdOff, cdOff + cdSize);
    const cdv = new DataView(cd.buffer);

    let contentEnd = cdOff;
    if (cdOff >= 24) {
      const pre = await readBytes(file, cdOff - 24, cdOff);
      if (new TextDecoder().decode(pre.subarray(8)) === 'APK Sig Block 42') {
        const pv = new DataView(pre.buffer);
        contentEnd = cdOff - (pv.getUint32(0, true) + pv.getUint32(4, true) * 4294967296) - 8;
      }
    }

    let entry = null;
    for (let p = 0; p < cd.length;) {
      if (cdv.getUint32(p, true) !== 0x02014b50) throw new Error('Repertoire ZIP corrompu');
      const nl = cdv.getUint16(p + 28, true), xl = cdv.getUint16(p + 30, true), cl = cdv.getUint16(p + 32, true);
      const name = new TextDecoder().decode(cd.subarray(p + 46, p + 46 + nl));
      if (name === 'resources.arsc') {
        entry = { cdPos: p, flags: cdv.getUint16(p + 8, true), method: cdv.getUint16(p + 10, true),
          compSize: cdv.getUint32(p + 20, true), localOff: cdv.getUint32(p + 42, true) };
        break;
      }
      p += 46 + nl + xl + cl;
    }
    if (!entry) throw new Error('resources.arsc introuvable');
    if (entry.method !== 0) throw new Error('resources.arsc compresse: non supporte');

    progress('Patch de l\'URL...', 5);
    const lh = await readBytes(file, entry.localOff, entry.localOff + 30);
    const lhv = new DataView(lh.buffer);
    const dataStart = entry.localOff + 30 + lhv.getUint16(26, true) + lhv.getUint16(28, true);
    const dataEnd = dataStart + entry.compSize;
    const header = await readBytes(file, entry.localOff, dataStart);
    const data = await readBytes(file, dataStart, dataEnd);

    let count = 0;
    for (let i = indexOf(data, oldB, 0); i >= 0; i = indexOf(data, oldB, i + oldB.length)) {
      data.set(newB, i); count++;
    }
    if (count === 0) {
      if (indexOf(data, enc.encode(newUrl), 0) >= 0) throw new Error('Cette APK est deja patchee. Prends l\'APK originale.');
      throw new Error('URL introuvable. Est-ce bien l\'APK originale du jeu ?');
    }
    const crc = crc32(data);
    new DataView(header.buffer).setUint32(14, crc, true);
    cdv.setUint32(entry.cdPos + 16, crc, true);

    const parts = [file.slice(0, entry.localOff), header, data];
    let after = dataEnd;
    if (entry.flags & 8) {
      const dd = await readBytes(file, dataEnd, dataEnd + 16);
      const ddv = new DataView(dd.buffer);
      const off = ddv.getUint32(0, true) === 0x08074b50 ? 4 : 0;
      ddv.setUint32(off, crc, true);
      const ddLen = off + 12;
      parts.push(dd.subarray(0, ddLen));
      after = dataEnd + ddLen;
    }
    if (after > contentEnd) throw new Error('Structure APK inattendue');
    parts.push(file.slice(after, contentEnd));
    const contents = new Blob(parts);

    const eocdDigest = eocd.slice();
    new DataView(eocdDigest.buffer).setUint32(16, contentEnd, true);

    const total = Math.ceil(contentEnd / CHUNK) + Math.ceil(cd.length / CHUNK) + Math.ceil(eocdDigest.length / CHUNK);
    const digests = [];
    const prefix = new Uint8Array(5); prefix[0] = 0xa5;
    async function hashChunk(chunk) {
      new DataView(prefix.buffer).setUint32(1, chunk.length, true);
      const buf = new Uint8Array(5 + chunk.length);
      buf.set(prefix, 0); buf.set(chunk, 5);
      digests.push(await sha256(buf));
      if (digests.length % 10 === 0) progress('Signature: ' + digests.length + '/' + total, 10 + Math.round(80 * digests.length / total));
    }
    for (let off = 0; off < contentEnd; off += CHUNK) await hashChunk(await readBytes(contents, off, Math.min(off + CHUNK, contentEnd)));
    for (let off = 0; off < cd.length; off += CHUNK) await hashChunk(cd.subarray(off, Math.min(off + CHUNK, cd.length)));
    for (let off = 0; off < eocdDigest.length; off += CHUNK) await hashChunk(eocdDigest.subarray(off, Math.min(off + CHUNK, eocdDigest.length)));
    const top = await sha256(concat([new Uint8Array([0x5a]), u32(digests.length)].concat(digests)));

    progress('Generation de la cle...', 92);
    const signer = await makeSigner();
    const signedData = concat([
      lp(lp(concat([u32(RSA_PKCS1_SHA256), lp(top)]))),
      lp(lp(signer.certDer)),
      u32(0),
    ]);
    const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', signer.privateKey, signedData));
    const signerBlob = concat([lp(signedData), lp(lp(concat([u32(RSA_PKCS1_SHA256), lp(sig)]))), lp(signer.spki)]);
    const value = lp(lp(signerBlob));
    const pair = concat([u64(4 + value.length), u32(V2_BLOCK_ID), value]);
    const blockSize = pair.length + 8 + 16;
    const block = concat([u64(blockSize), pair, u64(blockSize), enc.encode('APK Sig Block 42')]);

    const eocdFinal = eocd.slice();
    new DataView(eocdFinal.buffer).setUint32(16, contentEnd + block.length, true);

    progress('Termine', 100);
    return new Blob([contents, block, cd, eocdFinal], { type: 'application/vnd.android.package-archive' });
  }

  root.patchApk = patchApk;
})(typeof window !== 'undefined' ? window : globalThis);
