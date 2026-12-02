class ByteBuffer {
  constructor(data) {
    if (data) {
      this.buffer = Buffer.isBuffer(data) ? data : Buffer.from(data);
      this.position = 0;
    } else {
      this.buffer = Buffer.alloc(4096);
      this.position = 0;
      this.length = 0;
    }
  }

  ensure(needed) {
    const required = this.length + needed;
    if (required > this.buffer.length) {
      const newBuf = Buffer.alloc(Math.max(this.buffer.length * 2, required));
      this.buffer.copy(newBuf, 0, 0, this.length);
      this.buffer = newBuf;
    }
  }

  writeInt8(val) {
    this.ensure(1);
    this.buffer.writeInt8(val, this.length);
    this.length += 1;
  }

  writeInt16(val) {
    this.ensure(2);
    this.buffer.writeInt16BE(val, this.length);
    this.length += 2;
  }

  writeInt32(val) {
    this.ensure(4);
    this.buffer.writeInt32BE(val, this.length);
    this.length += 4;
  }

  writeInt64(val) {
    this.ensure(8);
    this.buffer.writeBigInt64BE(BigInt(val), this.length);
    this.length += 8;
  }

  writeFloat(val) {
    this.ensure(4);
    this.buffer.writeFloatBE(val, this.length);
    this.length += 4;
  }

  writeDouble(val) {
    this.ensure(8);
    this.buffer.writeDoubleBE(val, this.length);
    this.length += 8;
  }

  writeBool(val) {
    this.writeInt8(val ? 1 : 0);
  }

  writeString(str) {
    if (!str) {
      this.writeInt16(0);
      return;
    }
    const bytes = Buffer.from(str, 'utf8');
    this.writeInt16(bytes.length);
    this.ensure(bytes.length);
    bytes.copy(this.buffer, this.length);
    this.length += bytes.length;
  }

  writeRaw(buf) {
    this.ensure(buf.length);
    buf.copy(this.buffer, this.length);
    this.length += buf.length;
  }

  readInt8() {
    const val = this.buffer.readInt8(this.position);
    this.position += 1;
    return val;
  }

  readInt16() {
    const val = this.buffer.readInt16BE(this.position);
    this.position += 2;
    return val;
  }

  readInt32() {
    const val = this.buffer.readInt32BE(this.position);
    this.position += 4;
    return val;
  }

  readInt64() {
    const val = this.buffer.readBigInt64BE(this.position);
    this.position += 8;
    return Number(val);
  }

  readFloat() {
    const val = this.buffer.readFloatBE(this.position);
    this.position += 4;
    return val;
  }

  readDouble() {
    const val = this.buffer.readDoubleBE(this.position);
    this.position += 8;
    return val;
  }

  readBool() {
    return this.readInt8() !== 0;
  }

  readString() {
    const len = this.readInt16();
    if (len <= 0) return '';
    const str = this.buffer.toString('utf8', this.position, this.position + len);
    this.position += len;
    return str;
  }

  readBytes(len) {
    const bytes = this.buffer.subarray(this.position, this.position + len);
    this.position += len;
    return bytes;
  }

  remaining() {
    return (this.buffer.length || this.length) - this.position;
  }

  toBuffer() {
    return this.buffer.subarray(0, this.length);
  }
}

module.exports = { ByteBuffer };
