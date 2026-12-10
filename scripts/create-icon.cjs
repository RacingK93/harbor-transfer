const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crc32 = bytes => { let n = 0xffffffff; for (const b of bytes) { n ^= b; for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0); } return (n ^ 0xffffffff) >>> 0; };
function chunk(type, bytes) { const name = Buffer.from(type), out = Buffer.alloc(bytes.length + 12); out.writeUInt32BE(bytes.length); name.copy(out, 4); bytes.copy(out, 8); out.writeUInt32BE(crc32(Buffer.concat([name, bytes])), bytes.length + 8); return out; }
const pixels = Buffer.alloc(256 * (256 * 4 + 1));
const segments = [
  [128, 57, 202, 98], [202, 98, 128, 139], [128, 139, 54, 98], [54, 98, 128, 57],
  [54, 127, 128, 168], [128, 168, 202, 127], [54, 156, 128, 197], [128, 197, 202, 156]
];
const distance = (x, y, [x1, y1, x2, y2]) => { const t = Math.max(0, Math.min(1, ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2))); return Math.hypot(x - x1 - t * (x2 - x1), y - y1 - t * (y2 - y1)); };
for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
  const p = y * 1025 + 1 + x * 4;
  const corner = Math.hypot(Math.max(0, Math.abs(x - 127.5) - 79.5), Math.max(0, Math.abs(y - 127.5) - 79.5));
  const alpha = Math.max(0, Math.min(1, 48 - corner));
  const white = Math.max(0, Math.min(1, 4 - Math.min(...segments.map(s => distance(x, y, s)))));
  pixels[p] = 57 + (255 - 57) * white; pixels[p + 1] = 116 + (255 - 116) * white; pixels[p + 2] = 237 + (255 - 237) * white; pixels[p + 3] = Math.round(alpha * 255);
}
const header = Buffer.alloc(13); header.writeUInt32BE(256, 0); header.writeUInt32BE(256, 4); header[8] = 8; header[9] = 6;
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
const ico = Buffer.alloc(22); ico.writeUInt16LE(1, 2); ico.writeUInt16LE(1, 4); ico.writeUInt16LE(1, 10); ico.writeUInt16LE(32, 12); ico.writeUInt32LE(png.length, 14); ico.writeUInt32LE(22, 18);
fs.mkdirSync(path.resolve(__dirname, '../assets'), { recursive: true });
fs.writeFileSync(path.resolve(__dirname, '../assets/icon.ico'), Buffer.concat([ico, png]));
fs.writeFileSync(path.resolve(__dirname, '../assets/icon.png'), png);
