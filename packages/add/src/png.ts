// A flat picture of a voxel grid, as a PNG: seen from the front (along -z), each column's nearest voxel,
// darker with depth, transparent elsewhere. Lets 2D games use a thing that only has a 3D model.
import { deflateSync } from 'node:zlib';
import type { VoxelGrid } from '@continuum/world';

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type: string, data: Buffer) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

/** RGBA pixels (w*h*4) to PNG bytes. */
export function encodePng(w: number, h: number, rgba: Uint8Array): Buffer {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** Front view of a grid, scaled so the longer side is about `target` pixels. */
export function flatPng(g: VoxelGrid, target = 256): Buffer {
  const s = Math.max(1, Math.floor(target / Math.max(g.sx, g.sy)));
  const w = g.sx * s, h = g.sy * s;
  const px = new Uint8Array(w * h * 4);
  for (let x = 0; x < g.sx; x++) for (let y = 0; y < g.sy; y++) {
    let z = g.sz - 1;
    for (; z >= 0; z--) if (g.cells[(y * g.sz + z) * g.sx + x]) break;
    if (z < 0) continue;
    const c = g.palette[g.cells[(y * g.sz + z) * g.sx + x] - 1] ?? 0x888888;
    const shade = 1 - 0.35 * ((g.sz - 1 - z) / Math.max(1, g.sz - 1));
    const rgb = [(c >> 16) & 255, (c >> 8) & 255, c & 255].map((v) => Math.round(v * shade));
    for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) {
      const i = (((g.sy - 1 - y) * s + dy) * w + x * s + dx) * 4; // y up in the grid, down in the image
      px[i] = rgb[0]; px[i + 1] = rgb[1]; px[i + 2] = rgb[2]; px[i + 3] = 255;
    }
  }
  return encodePng(w, h, px);
}
