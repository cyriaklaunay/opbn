// Binary encoding used by the game client (Base.XBuffer, big-endian).
//
// Top-level message body:  int32 UniId, field mask, fields...
// Nested message:          int32 length (counts itself), field mask, fields...
// Field mask: one or more bytes; bits 0..6 of each byte flag present fields
// in order, bit 7 means "another mask byte follows" (ReqLogin uses FF FF FF 01
// for its 22 fields).
// Strings: int16 byte length + UTF-8.

class XWriter {
  constructor() {
    this.chunks = [];
  }

  raw(buf) { this.chunks.push(buf); return this; }

  byte(v) { const b = Buffer.alloc(1); b.writeUInt8(v & 0xff, 0); return this.raw(b); }

  bool(v) { return this.byte(v ? 1 : 0); }

  short(v) { const b = Buffer.alloc(2); b.writeInt16BE(v, 0); return this.raw(b); }

  int(v) { const b = Buffer.alloc(4); b.writeInt32BE(v | 0, 0); return this.raw(b); }

  long(v) { const b = Buffer.alloc(8); b.writeBigInt64BE(BigInt(v), 0); return this.raw(b); }

  string(s) {
    const data = Buffer.from(s == null ? '' : String(s), 'utf8');
    this.short(data.length);
    return this.raw(data);
  }

  // Marks the first `count` fields as present.
  fieldMask(count) {
    let n = count;
    while (n > 7) { this.byte(0xff); n -= 7; }
    return this.byte((1 << n) - 1);
  }

  // Nested message: length prefix (including itself) + mask + fields.
  nested(count, fill) {
    const inner = new XWriter();
    inner.fieldMask(count);
    fill(inner);
    const body = inner.toBuffer();
    this.int(body.length + 4);
    return this.raw(body);
  }

  toBuffer() { return Buffer.concat(this.chunks); }
}

class XReader {
  constructor(buf, offset = 0) {
    this.buf = buf;
    this.pos = offset;
  }

  get remaining() { return this.buf.length - this.pos; }

  byte() { return this.buf.readUInt8(this.pos++); }

  bool() { return this.byte() !== 0; }

  short() { const v = this.buf.readInt16BE(this.pos); this.pos += 2; return v; }

  int() { const v = this.buf.readInt32BE(this.pos); this.pos += 4; return v; }

  long() { const v = this.buf.readBigInt64BE(this.pos); this.pos += 8; return v; }

  string() {
    const len = this.short();
    if (len <= 0) return '';
    const s = this.buf.toString('utf8', this.pos, this.pos + len);
    this.pos += len;
    return s;
  }

  // Returns the number of fields present.
  fieldMask() {
    let count = 0;
    for (;;) {
      const b = this.byte();
      let i = 0;
      while (i < 7 && (b & (1 << i))) i++;
      count += i;
      if (!(b & 0x80)) return count;
    }
  }

  // Optional field: flag byte then value when flag != 0.
  opt(readFn) {
    if (this.remaining <= 0) return undefined;
    const flag = this.byte();
    return flag ? readFn.call(this) : undefined;
  }
}

module.exports = { XWriter, XReader };
