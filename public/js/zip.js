/* Minimal ZIP reader for the browser (and Node 18+ for tests).
   Reads the central directory from the end of the file, then inflates single
   entries on demand with the built-in DecompressionStream. Supports stored and
   deflated entries and ZIP64 sizes/offsets. Written for this project. */
(function (root) {
  'use strict';

  async function bytes(blob, start, end) {
    return new Uint8Array(await blob.slice(start, end).arrayBuffer());
  }
  const u16 = (b, o) => b[o] | (b[o + 1] << 8);
  const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  const u64 = (b, o) => u32(b, o) + u32(b, o + 4) * 0x100000000;

  function decodeName(raw, utf8) {
    try { return new TextDecoder(utf8 ? 'utf-8' : 'utf-8', {fatal: false}).decode(raw); } catch { return String.fromCharCode(...raw); }
  }

  // blob: a Blob/File. Returns {entries: [{name, size, compressedSize, method, offset}], read(entry) -> Blob}
  async function open(blob) {
    const size = blob.size;
    if (size < 22) throw Error('That file is too small to be a ZIP archive.');
    const tailLen = Math.min(size, 65557);
    const tail = await bytes(blob, size - tailLen, size);
    let eocd = -1;
    for (let i = tail.length - 22; i >= 0; i--) {
      if (u32(tail, i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw Error('That file is not a ZIP archive (no end-of-archive record).');
    let count = u16(tail, eocd + 10);
    let cdSize = u32(tail, eocd + 12);
    let cdOffset = u32(tail, eocd + 16);
    // ZIP64: the locator sits 20 bytes before the classic record.
    if ((count === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) && eocd >= 20 && u32(tail, eocd - 20) === 0x07064b50) {
      const z64Offset = u64(tail, eocd - 20 + 8);
      const z64 = await bytes(blob, z64Offset, z64Offset + 56);
      if (u32(z64, 0) !== 0x06064b50) throw Error('Damaged ZIP64 archive.');
      count = u64(z64, 32);
      cdSize = u64(z64, 40);
      cdOffset = u64(z64, 48);
    }
    if (cdOffset + cdSize > size) throw Error('The ZIP archive is incomplete. Was the download finished?');
    const cd = await bytes(blob, cdOffset, cdOffset + cdSize);
    const entries = [];
    let p = 0;
    for (let n = 0; n < count && p + 46 <= cd.length; n++) {
      if (u32(cd, p) !== 0x02014b50) throw Error('Damaged ZIP directory.');
      const flags = u16(cd, p + 8);
      const method = u16(cd, p + 10);
      let compressedSize = u32(cd, p + 20);
      let fileSize = u32(cd, p + 24);
      const nameLen = u16(cd, p + 28), extraLen = u16(cd, p + 30), commentLen = u16(cd, p + 32);
      let offset = u32(cd, p + 42);
      const name = decodeName(cd.subarray(p + 46, p + 46 + nameLen), flags & 0x800);
      // ZIP64 extra field holds the real values for fields set to 0xffffffff, in this order.
      let e = p + 46 + nameLen;
      const extraEnd = e + extraLen;
      while (e + 4 <= extraEnd) {
        const id = u16(cd, e), len = u16(cd, e + 2);
        if (id === 0x0001) {
          let q = e + 4;
          if (fileSize === 0xffffffff) { fileSize = u64(cd, q); q += 8; }
          if (compressedSize === 0xffffffff) { compressedSize = u64(cd, q); q += 8; }
          if (offset === 0xffffffff) { offset = u64(cd, q); q += 8; }
        }
        e += 4 + len;
      }
      if (!name.endsWith('/')) entries.push({name, size: fileSize, compressedSize, method, offset, encrypted: !!(flags & 1)});
      p = extraEnd + commentLen;
    }

    async function read(entry, type) {
      if (entry.encrypted) throw Error(entry.name + ' is encrypted.');
      const head = await bytes(blob, entry.offset, entry.offset + 30);
      if (u32(head, 0) !== 0x04034b50) throw Error('Damaged ZIP entry: ' + entry.name);
      const start = entry.offset + 30 + u16(head, 26) + u16(head, 28);
      const raw = blob.slice(start, start + entry.compressedSize);
      if (entry.method === 0) return new Blob([raw], {type: type || ''});
      if (entry.method !== 8) throw Error(entry.name + ' uses an unsupported compression method (' + entry.method + ').');
      const stream = raw.stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Blob([await new Response(stream).arrayBuffer()], {type: type || ''});
    }
    async function text(entry) {
      return (await read(entry)).text();
    }
    return {entries, read, text};
  }

  const api = {open};
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.Zip = api;
})(typeof window !== 'undefined' ? window : globalThis);
