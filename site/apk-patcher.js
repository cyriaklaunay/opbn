(function (root) {
  const CHUNK = 1024 * 1024;
  const V2_BLOCK_ID = 0x7109871a;
  const RSA_PKCS1_SHA256 = 0x0103;
  const SHIFT_ALIGN = 4096; // keeps page-aligned native libs aligned after a size change
  const enc = new TextEncoder();
  const dec = new TextDecoder();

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
  function crc32(u8, prev) {
    let c = prev == null ? -1 : (prev ^ -1);
    for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 255] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
  }
  // CRC-32 of a Blob, read in chunks (for entries too big to hold in memory).
  async function crc32Blob(blob, onChunk) {
    const CHUNK = 8 << 20;
    let c = 0;
    for (let p = 0; p < blob.size; p += CHUNK) {
      c = crc32(new Uint8Array(await blob.slice(p, p + CHUNK).arrayBuffer()), p === 0 ? null : c);
      if (onChunk) onChunk(Math.min(1, (p + CHUNK) / blob.size));
    }
    return blob.size === 0 ? 0 : c;
  }
  const dataLen = (d) => (d instanceof Blob ? d.size : d.length);
  // Script location, to fetch heroes_cfg.bin next to it.
  const SCRIPT_SRC = (typeof document !== 'undefined' && document.currentScript) ? document.currentScript.src : null;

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

  // ---------- LZ4 block decompression ----------
  function lz4Decompress(src, outSize) {
    const out = new Uint8Array(outSize);
    let s = 0, d = 0;
    while (s < src.length) {
      const token = src[s++];
      let lit = token >>> 4;
      if (lit === 15) { let b; do { b = src[s++]; lit += b; } while (b === 255); }
      out.set(src.subarray(s, s + lit), d); s += lit; d += lit;
      if (s >= src.length) break;
      const off = src[s] | (src[s + 1] << 8); s += 2;
      let ml = token & 15;
      if (ml === 15) { let b; do { b = src[s++]; ml += b; } while (b === 255); }
      ml += 4;
      let m = d - off;
      if (off === 0 || m < 0) throw new Error('LZ4 corrompu');
      for (let i = 0; i < ml; i++) out[d++] = out[m++];
    }
    if (d !== outSize) throw new Error('LZ4: taille inattendue');
    return out;
  }

  // ---------- Unity LocalConfig patch (assets/bin/Data/data.unity3d) ----------
  function rewriteLocalConfig(text, channelBase) {
    const cfg = JSON.parse(text);
    let n = 0;
    for (const env of Object.keys(cfg)) {
      const ch = cfg[env] && cfg[env].channelUrl;
      if (!ch) continue;
      for (const k of Object.keys(ch)) { ch[k] = [channelBase]; n++; }
    }
    if (!n) throw new Error('channelUrl introuvable dans LocalConfig');
    return JSON.stringify(cfg);
  }

  // Returns a new bundle whose length differs from the original by a multiple of SHIFT_ALIGN.
  function patchUnityBundle(f, channelBase) {
    const dv = new DataView(f.buffer, f.byteOffset, f.byteLength);
    let p = 0;
    const cstr = () => { const e = f.indexOf(0, p); const s = dec.decode(f.subarray(p, e)); p = e + 1; return s; };
    if (cstr() !== 'UnityFS') throw new Error('data.unity3d: format inconnu');
    const version = dv.getUint32(p, false); p += 4;
    cstr(); cstr();
    const sizeFieldPos = p;
    p += 8;
    const cbi = dv.getUint32(p, false), ubi = dv.getUint32(p + 4, false), flags = dv.getUint32(p + 8, false);
    p += 12;
    if (version >= 7) p = (p + 15) & ~15;
    if (flags & 0x80) throw new Error('data.unity3d: blocksInfo en fin de fichier non supporte');
    const headerEnd = p;
    const comp = flags & 0x3f;
    const biRaw = f.subarray(p, p + cbi);
    const bi = comp === 0 ? biRaw.slice() : lz4Decompress(biRaw, ubi);
    const bv = new DataView(bi.buffer);
    let q = 16;
    const nBlocks = bv.getInt32(q, false); q += 4;
    const blocks = [];
    for (let i = 0; i < nBlocks; i++) {
      blocks.push({ u: bv.getUint32(q, false), c: bv.getUint32(q + 4, false), fl: bv.getUint16(q + 8, false) });
      q += 10;
    }
    const nodesBytes = bi.subarray(q);

    let dataPos = headerEnd + cbi;
    let found = -1, newBlock = null;
    const needle = enc.encode('LocalConfig');
    for (let i = 0; i < blocks.length && found < 0; i++) {
      const b = blocks[i];
      const raw = f.subarray(dataPos, dataPos + b.c);
      dataPos += b.c;
      const bc = b.fl & 0x3f;
      if (bc !== 0 && bc !== 2 && bc !== 3) throw new Error('data.unity3d: compression non supportee (' + bc + ')');
      const block = bc === 0 ? raw.slice() : lz4Decompress(raw, b.u);
      for (let at = indexOf(block, needle, 0); at >= 0; at = indexOf(block, needle, at + 1)) {
        if (at < 4) continue;
        const bdv = new DataView(block.buffer);
        if (bdv.getUint32(at - 4, true) !== needle.length) continue;
        const lenPos = at + ((needle.length + 3) & ~3);
        if (lenPos + 4 > block.length) continue;
        const len = bdv.getUint32(lenPos, true);
        const start = lenPos + 4;
        if (start + len > block.length || block[start] !== 0x7b) continue;
        const oldText = block.subarray(start, start + len);
        if (indexOf(oldText, enc.encode('channelUrl'), 0) < 0) continue;
        const out = enc.encode(rewriteLocalConfig(dec.decode(oldText), channelBase));
        if (out.length > len) throw new Error('LocalConfig: nouvelle config trop longue');
        const padded = new Uint8Array(len).fill(0x20);
        padded.set(out.subarray(0, out.length - 1), 0);
        padded[len - 1] = 0x7d; // closing brace, padding spaces sit inside the root object
        block.set(padded, start);
        found = i; newBlock = block;
        break;
      }
    }
    if (found < 0) throw new Error('LocalConfig introuvable dans data.unity3d');

    // Rebuild: same blocks, the patched one stored raw, blocksInfo stored raw.
    const outBlocks = blocks.map((b, i) => i === found ? { u: b.u, c: b.u, fl: b.fl & ~0x3f } : b);
    const sizeFor = (extra) => headerEnd + (16 + 4 + 10 * (outBlocks.length + extra) + nodesBytes.length) +
      outBlocks.reduce((a, b) => a + b.c, 0);
    let pad = 0;
    if ((sizeFor(0) - f.length) % SHIFT_ALIGN !== 0) {
      pad = (SHIFT_ALIGN - ((sizeFor(1) - f.length) % SHIFT_ALIGN)) % SHIFT_ALIGN;
      if (pad === 0) pad = SHIFT_ALIGN;
      outBlocks.push({ u: pad, c: pad, fl: 0 });
    }
    const newBi = new Uint8Array(16 + 4 + 10 * outBlocks.length + nodesBytes.length);
    const nbv = new DataView(newBi.buffer);
    nbv.setInt32(16, outBlocks.length, false);
    outBlocks.forEach((b, i) => {
      nbv.setUint32(20 + i * 10, b.u, false);
      nbv.setUint32(24 + i * 10, b.c, false);
      nbv.setUint16(28 + i * 10, b.fl, false);
    });
    newBi.set(nodesBytes, 20 + 10 * outBlocks.length);

    const total = headerEnd + newBi.length + outBlocks.reduce((a, b) => a + b.c, 0);
    const out = new Uint8Array(total);
    out.set(f.subarray(0, headerEnd), 0);
    const odv = new DataView(out.buffer);
    odv.setUint32(sizeFieldPos, Math.floor(total / 4294967296), false);
    odv.setUint32(sizeFieldPos + 4, total >>> 0, false);
    odv.setUint32(sizeFieldPos + 8, newBi.length, false);
    odv.setUint32(sizeFieldPos + 12, newBi.length, false);
    odv.setUint32(sizeFieldPos + 16, (flags & ~0x3f) >>> 0, false);
    out.set(newBi, headerEnd);
    let w = headerEnd + newBi.length;
    let r = headerEnd + cbi;
    for (let i = 0; i < blocks.length; i++) {
      if (i === found) out.set(newBlock, w);
      else out.set(f.subarray(r, r + blocks[i].c), w);
      w += outBlocks[i].c; r += blocks[i].c;
    }
    // padding block (if any) is already zero-filled
    if ((out.length - f.length) % SHIFT_ALIGN !== 0) throw new Error('data.unity3d: alignement rate');
    return out;
  }

  // ---------- AndroidManifest.xml: targetSdkVersion ----------
  // Unity 2018.4.0 crashes at startup on Android 11+ ("Using memoryadresses
  // from more that 16GB of memory", SIGSEGV in libunity) because heap
  // pointers are tagged for apps targeting API 30+. Targeting API 29 turns
  // pointer tagging off.
  const ATTR_TARGET_SDK = 0x01010270;
  function patchTargetSdk(axml, target) {
    const v = new DataView(axml.buffer, axml.byteOffset, axml.byteLength);
    let ids = [], patched = 0, old = null;
    for (let p = 8; p + 8 <= axml.length;) {
      const type = v.getUint16(p, true), size = v.getUint32(p + 4, true);
      if (type === 0x0180) {
        for (let q = p + 8; q < p + size; q += 4) ids.push(v.getUint32(q, true));
      } else if (type === 0x0102) {
        const attrStart = p + 16 + v.getUint16(p + 24, true);
        const count = v.getUint16(p + 28, true);
        for (let k = 0; k < count; k++) {
          const a = attrStart + 20 * k;
          const name = v.getUint32(a + 4, true);
          if (ids[name] === ATTR_TARGET_SDK && axml[a + 15] === 0x10) {
            old = v.getUint32(a + 16, true);
            if (old > target) { v.setUint32(a + 16, target, true); patched++; }
          }
        }
      }
      if (!size) break;
      p += size;
    }
    if (old === null) throw new Error('targetSdkVersion introuvable');
    return patched;
  }

  // ---------- libunity.so (arm64-v8a): allocation tracking map ----------
  // Unity 2018.4.0 tracks every malloc'ed pointer in a map with only 5
  // slots of 4 GB address ranges ("Using memoryadresses from more that 16GB
  // of memory", then SIGSEGV). Recent Android spreads the heap over more
  // 4 GB ranges, so launches crash at random. Each slot now covers 32 GB
  // (root level indexes address bits 25..34: 1024 entries instead of 128).
  const LIBUNITY_PATCH = [
    // [file offset, original instruction, patched instruction]
    [0x9fd6a8, 0xd360fc28, 0xd363fc28], // lsr x8, x1, #32 -> #35   (Contains)
    [0x9fd710, 0xd3597c29, 0xd3598829], // ubfx x9, x1, #25, #7 -> #10
    [0x9fd78c, 0xd360fe89, 0xd363fe89], // lsr x9, x20, #32 -> #35  (Register)
    [0x9fd854, 0x52801020, 0x52808020], // mov w0, #0x81 -> #0x401 (root size)
    [0x9fd874, 0xf902011f, 0xf910011f], // str xzr, [x8, #0x400] -> #0x2000
    [0x9fd87c, 0xd3597e95, 0xd3598a95], // ubfx x21, x20, #25, #7 -> #10
    [0x9fd988, 0xb9440109, 0xb9600109], // ldr w9, [x8, #0x400] -> #0x2000
    [0x9fd998, 0xb9040109, 0xb9200109], // str w9, [x8, #0x400] -> #0x2000
    [0x9fd9e4, 0xd360fe89, 0xd363fe89], // lsr x9, x20, #32 -> #35  (Unregister)
    [0x9fdaa8, 0xd3597e96, 0xd3598a96], // ubfx x22, x20, #25, #7 -> #10
    [0x9fdba8, 0xb9440109, 0xb9600109], // ldr w9, [x8, #0x400] -> #0x2000
    [0x9fdbb0, 0xb9040109, 0xb9200109], // str w9, [x8, #0x400] -> #0x2000
  ];
  function patchLibUnity(so) {
    const v = new DataView(so.buffer, so.byteOffset, so.byteLength);
    for (const [off, from] of LIBUNITY_PATCH) {
      if (v.getUint32(off, true) !== from) throw new Error('libunity.so: version inattendue (0x' + off.toString(16) + ')');
    }
    for (const [off, , to] of LIBUNITY_PATCH) v.setUint32(off, to, true);
  }

  async function inflateRaw(u8) {
    const ds = new DecompressionStream('deflate-raw');
    return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(ds)).arrayBuffer());
  }
  async function deflateRaw(u8) {
    const cs = new CompressionStream('deflate-raw');
    return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(cs)).arrayBuffer());
  }

  // ---------- signing ----------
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

  // opts: { oldUrl, newUrl, channelBase }
  //  - replaces the launcher config URL inside resources.arsc (same length)
  //  - points Unity's LocalConfig channelUrl (data.unity3d) at channelBase
  //  - drops the old signing block and writes a fresh APK Signature Scheme v2 block.
  async function patchApk(file, opts, onProgress) {
    const progress = onProgress || function () {};
    const { oldUrl, newUrl, channelBase } = opts;
    // Known launcher URLs from the original Yonko Combat and Voyage Chronicles resource tables.
    const knownUrls = [...new Set([oldUrl, 'http://hzcdn.morlia.com/res/moya_sh_android/haizei_zs/config/version_config.json'])];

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
      if (dec.decode(pre.subarray(8)) === 'APK Sig Block 42') {
        const pv = new DataView(pre.buffer);
        contentEnd = cdOff - (pv.getUint32(0, true) + pv.getUint32(4, true) * 4294967296) - 8;
      }
    }

    const entries = [];
    for (let p = 0; p < cd.length;) {
      if (cdv.getUint32(p, true) !== 0x02014b50) throw new Error('Repertoire ZIP corrompu');
      const nl = cdv.getUint16(p + 28, true), xl = cdv.getUint16(p + 30, true), cl = cdv.getUint16(p + 32, true);
      entries.push({
        cdPos: p, name: dec.decode(cd.subarray(p + 46, p + 46 + nl)),
        flags: cdv.getUint16(p + 8, true), method: cdv.getUint16(p + 10, true),
        compSize: cdv.getUint32(p + 20, true), localOff: cdv.getUint32(p + 42, true),
      });
      p += 46 + nl + xl + cl;
    }
    entries.sort((a, b) => a.localOff - b.localOff);
    entries.forEach((en, i) => { en.spanEnd = i + 1 < entries.length ? entries[i + 1].localOff : contentEnd; });
    const byName = (n, anyMethod) => {
      const en = entries.find(x => x.name === n);
      if (!en) throw new Error(n + ' introuvable');
      if (en.method !== 0 && !anyMethod) throw new Error(n + ' compresse: non supporte');
      return en;
    };

    async function loadEntry(en) {
      const lh = await readBytes(file, en.localOff, en.localOff + 30);
      const lhv = new DataView(lh.buffer);
      const dataStart = en.localOff + 30 + lhv.getUint16(26, true) + lhv.getUint16(28, true);
      return {
        header: await readBytes(file, en.localOff, dataStart),
        data: await readBytes(file, dataStart, dataStart + en.compSize),
        dataEnd: dataStart + en.compSize,
      };
    }

    // 1) resources.arsc: launcher config URL
    progress('Patch de l\'URL...', 3);
    const arsc = byName('resources.arsc');
    const arscE = await loadEntry(arsc);
    let count = 0;
    const matches = knownUrls.filter(url => indexOf(arscE.data, enc.encode(url), 0) >= 0);
    if (matches.length > 1) throw new Error('Plusieurs canaux détectés : APK à vérifier');
    for (const original of matches) {
      if (newUrl.length >= original.length) throw new Error('Nouvelle URL trop longue');
      const oldB = enc.encode(original);
      const newB = enc.encode(newUrl + '?' + 'x'.repeat(original.length - newUrl.length - 1));
      for (let i = indexOf(arscE.data, oldB, 0); i >= 0; i = indexOf(arscE.data, oldB, i + oldB.length)) {
        arscE.data.set(newB, i); count++;
      }
    }
    if (count === 0) {
      if (indexOf(arscE.data, enc.encode(newUrl), 0) >= 0) throw new Error('Cette APK est deja patchee. Prends l\'APK originale.');
      throw new Error('URL introuvable. Est-ce bien l\'APK originale du jeu ?');
    }
    arsc.newData = arscE.data; arsc.loaded = arscE;

    // 2) data.unity3d: Unity LocalConfig channelUrl
    progress('Patch de la config Unity...', 6);
    const unity = byName('assets/bin/Data/data.unity3d');
    const unityE = await loadEntry(unity);
    unity.newData = patchUnityBundle(unityE.data, channelBase);
    unity.loaded = unityE;

    // Replaces the content of a (possibly deflated) entry; pads the local
    // header with an alignment extra field (0xd935, as zipalign does) so the
    // total shift stays page-aligned.
    async function replaceEntry(en, loaded, raw) {
      en.newCrc = crc32(raw);
      en.newUncomp = raw.length;
      en.newData = en.method === 8 ? await deflateRaw(raw) : raw;
      en.loaded = loaded;
      const lhv = new DataView(loaded.header.buffer);
      const oldLen = loaded.header.length + en.compSize;
      const baseHeader = loaded.header.subarray(0, 30 + lhv.getUint16(26, true));
      let pad = ((oldLen - baseHeader.length - en.newData.length) % SHIFT_ALIGN + SHIFT_ALIGN) % SHIFT_ALIGN;
      while (pad < 6) pad += SHIFT_ALIGN;
      const extra = new Uint8Array(pad);
      const xv = new DataView(extra.buffer);
      xv.setUint16(0, 0xd935, true); xv.setUint16(2, pad - 4, true); xv.setUint16(4, 4, true);
      const header = concat([baseHeader, extra]);
      new DataView(header.buffer).setUint16(28, pad, true);
      en.newHeader = header;
    }
    async function loadRaw(en) {
      const loaded = await loadEntry(en);
      return { loaded, raw: en.method === 8 ? await inflateRaw(loaded.data) : loaded.data };
    }

    // 3) AndroidManifest.xml: target API 29 (disables heap pointer tagging)
    progress('Patch du manifest...', 7);
    const man = byName('AndroidManifest.xml', true);
    const manR = await loadRaw(man);
    if (patchTargetSdk(manR.raw, 29)) await replaceEntry(man, manR.loaded, manR.raw);

    // 4) libunity.so (arm64): widen the allocation-tracking map (startup crash)
    progress('Patch du moteur Unity (crash au lancement)...', 8);
    const lib = byName('lib/arm64-v8a/libunity.so', true);
    const libR = await loadRaw(lib);
    patchLibUnity(libR.raw);
    await replaceEntry(lib, libR.loaded, libR.raw);

    // 5) game tables (stored resource pack): swap the config bundle for one
    // that adds the unreleased heroes found in the game files (Kaido, Weevil).
    if (opts.heroesBundle !== false) {
      progress('Ajout des nouveaux heros...', 9);
      const PACK = 'assets/tex_retail_shrewd_fiery_clever.bytes';
      const CFG_OFF = 217863580, CFG_SLOT = 2919558;
      const pack = entries.find(x => x.name === PACK);
      if (!pack) throw new Error('Pack de ressources introuvable : APK non supportee');
      if (pack.method !== 0) throw new Error('Pack de ressources compresse : APK non supportee');
      const lh = await readBytes(file, pack.localOff, pack.localOff + 30);
      const lhv = new DataView(lh.buffer);
      const header = await readBytes(file, pack.localOff, pack.localOff + 30 + lhv.getUint16(26, true) + lhv.getUint16(28, true));
      const dataStart = pack.localOff + header.length;
      const cur = await readBytes(file, dataStart + CFG_OFF, dataStart + CFG_OFF + 37);
      const cv = new DataView(cur.buffer);
      if (dec.decode(cur.subarray(0, 7)) !== 'UnityFS' || cv.getUint32(29) !== 0 || cv.getUint32(33) !== CFG_SLOT) {
        throw new Error('Tables du jeu inattendues : APK non supportee');
      }
      // data.unity3d must be the original one: the replacement below is
      // that file with LocalConfig patched and the embedded tables updated.
      const DATA_CRC = 0x8bf39ce4;
      if ((cdv.getUint32(unity.cdPos + 16, true) >>> 0) !== DATA_CRC) throw new Error('data.unity3d inattendu : APK non supportee');
      const fetchBin = async (name, given) => {
        if (given instanceof Uint8Array) return given;
        const url = new URL(name, opts.heroesBase || SCRIPT_SRC || location.href).href;
        const r = await fetch(url, { cache: 'no-store' });
        if (!r.ok) throw new Error('Telechargement des nouveaux heros impossible (' + r.status + ')');
        return new Uint8Array(await r.arrayBuffer());
      };
      const bundle = await fetchBin('heroes_cfg.bin', opts.heroesBundle);
      const dataHeroes = await fetchBin('data_heroes.unity3d', opts.heroesData);
      if (dec.decode(dataHeroes.subarray(0, 7)) !== 'UnityFS') throw new Error('Fichier des heros invalide');
      await replaceEntry(unity, unityE, dataHeroes);
      if (dec.decode(bundle.subarray(0, 7)) !== 'UnityFS' || bundle.length > CFG_SLOT) throw new Error('Fichier des heros invalide');
      const padded = new Uint8Array(CFG_SLOT);
      padded.set(bundle);
      const newData = new Blob([
        file.slice(dataStart, dataStart + CFG_OFF),
        padded,
        file.slice(dataStart + CFG_OFF + CFG_SLOT, dataStart + pack.compSize),
      ]);
      progress('Verification du pack (CRC)...', 10);
      pack.newCrc = await crc32Blob(newData, f => progress('Verification du pack (CRC)...', 10 + Math.round(f * 15)));
      pack.newUncomp = newData.size;
      pack.newData = newData;
      pack.loaded = { header, dataEnd: dataStart + pack.compSize };
    }

    // 6) rebuild ZIP contents
    const parts = [];
    let shift = 0, cursor = 0;
    for (const en of entries) {
      en.newLocalOff = en.localOff + shift;
      if (!en.newData) continue;
      parts.push(file.slice(cursor, en.localOff));
      const { dataEnd } = en.loaded;
      const header = en.newHeader || en.loaded.header;
      const crc = en.newCrc != null ? en.newCrc : crc32(en.newData);
      const newLen = dataLen(en.newData);
      const uncomp = en.newUncomp != null ? en.newUncomp : newLen;
      const hv = new DataView(header.buffer, header.byteOffset, header.byteLength);
      hv.setUint32(14, crc, true);
      if (!(en.flags & 8)) { hv.setUint32(18, newLen, true); hv.setUint32(22, uncomp, true); }
      parts.push(header, en.newData);
      let after = dataEnd;
      if (en.flags & 8) {
        const dd = await readBytes(file, dataEnd, dataEnd + 16);
        const ddv = new DataView(dd.buffer);
        const off = ddv.getUint32(0, true) === 0x08074b50 ? 4 : 0;
        ddv.setUint32(off, crc, true);
        ddv.setUint32(off + 4, newLen, true);
        ddv.setUint32(off + 8, uncomp, true);
        parts.push(dd.subarray(0, off + 12));
        after = dataEnd + off + 12;
      }
      if (after > en.spanEnd) throw new Error('Structure APK inattendue');
      cdv.setUint32(en.cdPos + 16, crc, true);
      cdv.setUint32(en.cdPos + 20, newLen, true);
      cdv.setUint32(en.cdPos + 24, uncomp, true);
      shift += (header.length + newLen) - (en.loaded.header.length + en.compSize);
      cursor = after;
    }
    parts.push(file.slice(cursor, contentEnd));
    if (shift % SHIFT_ALIGN !== 0) throw new Error('Decalage non aligne');
    for (const en of entries) cdv.setUint32(en.cdPos + 42, en.newLocalOff, true);
    const contents = new Blob(parts);
    const newContentEnd = contentEnd + shift;
    if (contents.size !== newContentEnd) throw new Error('Taille incoherente');

    const eocdDigest = eocd.slice();
    new DataView(eocdDigest.buffer).setUint32(16, newContentEnd, true);

    const total = Math.ceil(newContentEnd / CHUNK) + Math.ceil(cd.length / CHUNK) + Math.ceil(eocdDigest.length / CHUNK);
    const digests = [];
    const prefix = new Uint8Array(5); prefix[0] = 0xa5;
    async function hashChunk(chunk) {
      new DataView(prefix.buffer).setUint32(1, chunk.length, true);
      const buf = new Uint8Array(5 + chunk.length);
      buf.set(prefix, 0); buf.set(chunk, 5);
      digests.push(await sha256(buf));
      if (digests.length % 10 === 0) progress('Signature: ' + digests.length + '/' + total, 25 + Math.round(65 * digests.length / total));
    }
    for (let off = 0; off < newContentEnd; off += CHUNK) await hashChunk(await readBytes(contents, off, Math.min(off + CHUNK, newContentEnd)));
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
    new DataView(eocdFinal.buffer).setUint32(16, newContentEnd + block.length, true);

    progress('Termine', 100);
    return new Blob([contents, block, cd, eocdFinal], { type: 'application/vnd.android.package-archive' });
  }

  root.patchApk = patchApk;
  root.patchUnityBundle = patchUnityBundle;
  root.patchLibUnity = patchLibUnity;
})(typeof window !== 'undefined' ? window : globalThis);
