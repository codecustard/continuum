// Reading a thing's `model` files into voxels (docs/vocabulary.md#components, docs/content.md#assets).
// readVox: MagicaVoxel .vox -> a Y-up voxel grid. glbToVoxels: glTF binary -> a voxel grid at cell_m metres per cell.
// Both treat the bytes as untrusted: caps first, every offset checked, an error string instead of a throw.
// Conformance section `model-read`.

/** A block of voxels, Y up. cells[(y * sz + z) * sx + x]: 0 empty, else 1..255, a colour palette[c - 1] as 0xRRGGBB. */
export interface VoxelGrid { sx: number; sy: number; sz: number; cells: Uint8Array; palette: number[] }
export type ModelRead = { ok: true; grid: VoxelGrid } | { ok: false; error: string };

export const MODEL_LIMITS = { voxBytes: 4 * 1024 * 1024, glbBytes: 16 * 1024 * 1024, axis: 256, nodes: 1024, depth: 32, triangles: 1_000_000, samples: 20_000_000 };

/** MagicaVoxel's default palette (used when a file has no RGBA chunk): colour index c is entry c - 1. */
export const VOX_DEFAULT_PALETTE: readonly number[] = [0xffffff, 0xffffcc, 0xffff99, 0xffff66, 0xffff33, 0xffff00, 0xffccff, 0xffcccc, 0xffcc99, 0xffcc66, 0xffcc33, 0xffcc00, 0xff99ff, 0xff99cc, 0xff9999, 0xff9966, 0xff9933, 0xff9900, 0xff66ff, 0xff66cc, 0xff6699, 0xff6666, 0xff6633, 0xff6600, 0xff33ff, 0xff33cc, 0xff3399, 0xff3366, 0xff3333, 0xff3300, 0xff00ff, 0xff00cc, 0xff0099, 0xff0066, 0xff0033, 0xff0000, 0xccffff, 0xccffcc, 0xccff99, 0xccff66, 0xccff33, 0xccff00, 0xccccff, 0xcccccc, 0xcccc99, 0xcccc66, 0xcccc33, 0xcccc00, 0xcc99ff, 0xcc99cc, 0xcc9999, 0xcc9966, 0xcc9933, 0xcc9900, 0xcc66ff, 0xcc66cc, 0xcc6699, 0xcc6666, 0xcc6633, 0xcc6600, 0xcc33ff, 0xcc33cc, 0xcc3399, 0xcc3366, 0xcc3333, 0xcc3300, 0xcc00ff, 0xcc00cc, 0xcc0099, 0xcc0066, 0xcc0033, 0xcc0000, 0x99ffff, 0x99ffcc, 0x99ff99, 0x99ff66, 0x99ff33, 0x99ff00, 0x99ccff, 0x99cccc, 0x99cc99, 0x99cc66, 0x99cc33, 0x99cc00, 0x9999ff, 0x9999cc, 0x999999, 0x999966, 0x999933, 0x999900, 0x9966ff, 0x9966cc, 0x996699, 0x996666, 0x996633, 0x996600, 0x9933ff, 0x9933cc, 0x993399, 0x993366, 0x993333, 0x993300, 0x9900ff, 0x9900cc, 0x990099, 0x990066, 0x990033, 0x990000, 0x66ffff, 0x66ffcc, 0x66ff99, 0x66ff66, 0x66ff33, 0x66ff00, 0x66ccff, 0x66cccc, 0x66cc99, 0x66cc66, 0x66cc33, 0x66cc00, 0x6699ff, 0x6699cc, 0x669999, 0x669966, 0x669933, 0x669900, 0x6666ff, 0x6666cc, 0x666699, 0x666666, 0x666633, 0x666600, 0x6633ff, 0x6633cc, 0x663399, 0x663366, 0x663333, 0x663300, 0x6600ff, 0x6600cc, 0x660099, 0x660066, 0x660033, 0x660000, 0x33ffff, 0x33ffcc, 0x33ff99, 0x33ff66, 0x33ff33, 0x33ff00, 0x33ccff, 0x33cccc, 0x33cc99, 0x33cc66, 0x33cc33, 0x33cc00, 0x3399ff, 0x3399cc, 0x339999, 0x339966, 0x339933, 0x339900, 0x3366ff, 0x3366cc, 0x336699, 0x336666, 0x336633, 0x336600, 0x3333ff, 0x3333cc, 0x333399, 0x333366, 0x333333, 0x333300, 0x3300ff, 0x3300cc, 0x330099, 0x330066, 0x330033, 0x330000, 0x00ffff, 0x00ffcc, 0x00ff99, 0x00ff66, 0x00ff33, 0x00ff00, 0x00ccff, 0x00cccc, 0x00cc99, 0x00cc66, 0x00cc33, 0x00cc00, 0x0099ff, 0x0099cc, 0x009999, 0x009966, 0x009933, 0x009900, 0x0066ff, 0x0066cc, 0x006699, 0x006666, 0x006633, 0x006600, 0x0033ff, 0x0033cc, 0x003399, 0x003366, 0x003333, 0x003300, 0x0000ff, 0x0000cc, 0x000099, 0x000066, 0x000033, 0xee0000, 0xdd0000, 0xbb0000, 0xaa0000, 0x880000, 0x770000, 0x550000, 0x440000, 0x220000, 0x110000, 0x00ee00, 0x00dd00, 0x00bb00, 0x00aa00, 0x008800, 0x007700, 0x005500, 0x004400, 0x002200, 0x001100, 0x0000ee, 0x0000dd, 0x0000bb, 0x0000aa, 0x000088, 0x000077, 0x000055, 0x000044, 0x000022, 0x000011, 0xeeeeee, 0xdddddd, 0xbbbbbb, 0xaaaaaa, 0x888888, 0x777777, 0x555555, 0x444444, 0x222222, 0x111111];

const fail = (error: string): ModelRead => ({ ok: false, error });

/**
 * Read the first model of a .vox file. `up` is the file's up axis as the `model` component says it
 * (`y` default). With `"z"` (MagicaVoxel's own) a voxel (x, y, z) of a file sized (X, Y, Z) becomes
 * (x, z, Y - 1 - y) of a grid sized (X, Z, Y): the inverse of how docs/vocabulary.md says to write one.
 * Later voxels at the same cell win; colour index 0 is empty. Scene chunks (nTRN, nGRP, ...) are ignored.
 */
export function readVox(bytes: Uint8Array, up: 'y' | 'z' = 'y'): ModelRead {
  if (bytes.length > MODEL_LIMITS.voxBytes) return fail('too big');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const id = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (bytes.length < 20 || id(0) !== 'VOX ' || id(8) !== 'MAIN') return fail('not a vox file');
  let size: number[] | null = null, voxels: [number, number] | null = null, rgba = -1;
  for (let o = 20; o < bytes.length; ) {
    if (o + 12 > bytes.length) return fail('truncated');
    const n = dv.getUint32(o + 4, true), m = dv.getUint32(o + 8, true);
    const body = o + 12;
    if (body + n + m > bytes.length) return fail('truncated');
    const kind = id(o);
    if (kind === 'SIZE' && !size) {
      if (n < 12) return fail('truncated');
      size = [dv.getUint32(body, true), dv.getUint32(body + 4, true), dv.getUint32(body + 8, true)];
    } else if (kind === 'XYZI' && size && !voxels) {
      if (n < 4) return fail('truncated');
      const count = dv.getUint32(body, true);
      if (count > (n - 4) / 4) return fail('truncated');
      voxels = [body + 4, count];
    } else if (kind === 'RGBA' && rgba < 0) {
      if (n < 1024) return fail('truncated');
      rgba = body;
    }
    o = body + n + m;
  }
  if (!size || !voxels) return fail('no model');
  if (size.some((s) => s < 1 || s > MODEL_LIMITS.axis)) return fail('size out of range');
  const [X, Y, Z] = size;
  const [sx, sy, sz] = up === 'z' ? [X, Z, Y] : [X, Y, Z];
  const cells = new Uint8Array(sx * sy * sz);
  for (let i = 0; i < voxels[1]; i++) {
    const p = voxels[0] + 4 * i;
    const x = bytes[p], y = bytes[p + 1], z = bytes[p + 2], c = bytes[p + 3];
    if (x >= X || y >= Y || z >= Z) return fail('voxel outside size');
    if (!c) continue;
    const [gx, gy, gz] = up === 'z' ? [x, z, Y - 1 - y] : [x, y, z];
    cells[(gy * sz + gz) * sx + gx] = c;
  }
  const palette = rgba < 0 ? [...VOX_DEFAULT_PALETTE]
    : Array.from({ length: 255 }, (_, i) => (bytes[rgba + 4 * i] << 16) | (bytes[rgba + 4 * i + 1] << 8) | bytes[rgba + 4 * i + 2]);
  return { ok: true, grid: { sx, sy, sz, cells, palette } };
}

type Mat = number[]; // column-major 4x4, as glTF
const identity = (): Mat => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a: Mat, b: Mat): Mat {
  const r = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + row] * b[c * 4 + k];
    r[c * 4 + row] = s;
  }
  return r;
}
function trs(node: any): Mat | null {
  if (node.matrix !== undefined) {
    if (!Array.isArray(node.matrix) || node.matrix.length !== 16 || !node.matrix.every((v: any) => typeof v === 'number' && Number.isFinite(v))) return null;
    return node.matrix.slice();
  }
  const vec = (v: any, n: number, d: number[]) => (v === undefined ? d : Array.isArray(v) && v.length === n && v.every((x: any) => typeof x === 'number' && Number.isFinite(x)) ? v : null);
  const t = vec(node.translation, 3, [0, 0, 0]), q = vec(node.rotation, 4, [0, 0, 0, 1]), s = vec(node.scale, 3, [1, 1, 1]);
  if (!t || !q || !s) return null;
  const [x, y, z, w] = q;
  const r = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, 0, 0, 0, 1];
  return [r[0] * s[0], r[1] * s[0], r[2] * s[0], 0, r[4] * s[1], r[5] * s[1], r[6] * s[1], 0, r[8] * s[2], r[9] * s[2], r[10] * s[2], 0, t[0], t[1], t[2], 1];
}
const toSrgb8 = (c: number) => {
  const v = c <= 0 ? 0 : c >= 1 ? 1 : c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.round(v * 255);
};

/**
 * Turn a .glb into voxels, `cell_m` metres per cell (the `model` component's `cell_m` if it has one).
 * Reads the default scene (node matrices or TRS), triangle primitives (mode 4) with float POSITION, optional
 * indices (u8/u16/u32), COLOR_0 (float, or normalized u8/u16; VEC3 or VEC4) times the material's
 * baseColorFactor. Textures are not read. Each triangle is cut into k x k pieces (k = ceil(longest edge /
 * half a cell)); the centre of each piece, moved half a cell inward (against the face's normal), marks its
 * cell, counted from the lowest corner of all the triangles. Only the surface is marked (hollow). The first
 * triangle to mark a cell sets its colour (its first vertex's). Colours (linear -> sRGB 8-bit) get palette
 * entries in order of first use; past 255, the nearest. The grid is the box of marked cells.
 */
export function glbToVoxels(bytes: Uint8Array, cell_m: number): ModelRead {
  if (!(typeof cell_m === 'number' && cell_m > 0 && Number.isFinite(cell_m))) return fail('bad cell size');
  if (bytes.length > MODEL_LIMITS.glbBytes) return fail('too big');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 20 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'glTF') return fail('not a glb file');
  if (dv.getUint32(4, true) !== 2) return fail('not glTF 2');
  if (dv.getUint32(8, true) !== bytes.length) return fail('length mismatch');
  const jlen = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== 0x4e4f534a || 20 + jlen > bytes.length) return fail('bad json chunk');
  let gl: any;
  try { gl = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(20, 20 + jlen))); } catch { return fail('bad json chunk'); }
  if (!gl || typeof gl !== 'object' || Array.isArray(gl)) return fail('bad json chunk');
  let bin: Uint8Array | null = null;
  const bo = 20 + jlen;
  if (bo + 8 <= bytes.length) {
    const blen = dv.getUint32(bo, true);
    if (dv.getUint32(bo + 4, true) !== 0x004e4942 || bo + 8 + blen > bytes.length) return fail('bad bin chunk');
    bin = bytes.subarray(bo + 8, bo + 8 + blen);
  }
  const arr = (v: any) => (Array.isArray(v) ? v : []);
  const accessors = arr(gl.accessors), views = arr(gl.bufferViews), buffers = arr(gl.buffers), meshes = arr(gl.meshes), nodes = arr(gl.nodes), materials = arr(gl.materials);
  if (nodes.length > MODEL_LIMITS.nodes) return fail('too many nodes');

  // An accessor as a reader of numbers: [count, comps, get(i, c)]
  const COMPS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const SIZES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
  const reader = (i: any): { count: number; comps: number; type: number; get: (k: number, c: number) => number } | string => {
    const a = Number.isInteger(i) ? accessors[i] : undefined;
    if (!a || typeof a !== 'object') return 'bad accessor';
    if (a.sparse !== undefined) return 'sparse accessors not supported';
    const comps = COMPS[a.type], size = SIZES[a.componentType], count = a.count;
    if (!comps || !size || !Number.isInteger(count) || count < 0) return 'bad accessor';
    const v = Number.isInteger(a.bufferView) ? views[a.bufferView] : undefined;
    if (!v || typeof v !== 'object') return 'bad accessor';
    const b = Number.isInteger(v.buffer) ? buffers[v.buffer] : undefined;
    if (!b || v.buffer !== 0 || b.uri !== undefined || !bin) return 'external buffers not supported';
    const vo = v.byteOffset ?? 0, vl = v.byteLength, ao = a.byteOffset ?? 0;
    if (![vo, vl, ao].every((n) => Number.isInteger(n) && n >= 0) || vo + vl > bin.length) return 'bad accessor';
    const elem = comps * size, stride = v.byteStride ?? elem;
    if (!Number.isInteger(stride) || stride < elem) return 'bad accessor';
    if (count > 0 && ao + stride * (count - 1) + elem > vl) return 'bad accessor';
    const base = bin.byteOffset + vo + ao, d = new DataView(bin.buffer);
    const t = a.componentType;
    const get = (k: number, c: number) => {
      const p = base + k * stride + c * size;
      return t === 5126 ? d.getFloat32(p, true) : t === 5125 ? d.getUint32(p, true) : t === 5123 ? d.getUint16(p, true) : t === 5121 ? d.getUint8(p) : t === 5122 ? d.getInt16(p, true) : d.getInt8(p);
    };
    return { count, comps, type: t, get };
  };

  type Tri = { a: number[]; b: number[]; c: number[]; rgb: number };
  const tris: Tri[] = [];
  const draw = (mesh: any, m: Mat): string | null => {
    for (const prim of arr(mesh?.primitives)) {
      if (!prim || typeof prim !== 'object') return 'bad mesh';
      if ((prim.mode ?? 4) !== 4) continue;
      const pos = reader(prim.attributes?.POSITION);
      if (typeof pos === 'string') return pos;
      if (pos.type !== 5126 || pos.comps !== 3) return 'bad accessor';
      let col: ReturnType<typeof reader> | null = null;
      if (prim.attributes?.COLOR_0 !== undefined) {
        col = reader(prim.attributes.COLOR_0);
        if (typeof col === 'string') return col;
        if (![5126, 5121, 5123].includes(col.type) || col.comps < 3 || col.count < pos.count) return 'bad accessor';
      }
      let idx: ReturnType<typeof reader> | null = null;
      if (prim.indices !== undefined) {
        idx = reader(prim.indices);
        if (typeof idx === 'string') return idx;
        if (![5121, 5123, 5125].includes(idx.type) || idx.comps !== 1) return 'bad accessor';
      }
      const mat = Number.isInteger(prim.material) ? materials[prim.material] : undefined;
      const f = mat?.pbrMetallicRoughness?.baseColorFactor;
      const factor = Array.isArray(f) && f.length === 4 && f.every((x: any) => typeof x === 'number' && Number.isFinite(x)) ? f : [1, 1, 1, 1];
      const n = idx ? idx.count : pos.count;
      const vert = (k: number): number[] | null => {
        const i = idx ? idx.get(k, 0) : k;
        if (i >= pos.count) return null;
        const x = pos.get(i, 0), y = pos.get(i, 1), z = pos.get(i, 2);
        return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], i];
      };
      const colour = (i: number) => {
        const norm = (c: number) => (!col || typeof col === 'string' ? 1 : col.type === 5126 ? col.get(i, c) : col.type === 5121 ? col.get(i, c) / 255 : col.get(i, c) / 65535);
        return (toSrgb8(norm(0) * factor[0]) << 16) | (toSrgb8(norm(1) * factor[1]) << 8) | toSrgb8(norm(2) * factor[2]);
      };
      for (let t = 0; t + 2 < n; t += 3) {
        if (tris.length >= MODEL_LIMITS.triangles) return 'too many triangles';
        const a = vert(t), b = vert(t + 1), c = vert(t + 2);
        if (!a || !b || !c) return 'index out of range';
        if (![...a, ...b, ...c].every(Number.isFinite)) return 'bad position';
        tris.push({ a, b, c, rgb: colour(a[3]) });
      }
    }
    return null;
  };
  const scenes = arr(gl.scenes);
  const scene = scenes[Number.isInteger(gl.scene) ? gl.scene : 0];
  const visit = (ni: any, parent: Mat, depth: number, seen: Set<number>): string | null => {
    if (!Number.isInteger(ni) || !nodes[ni] || seen.has(ni)) return 'bad node';
    if (depth > MODEL_LIMITS.depth) return 'nodes too deep';
    seen.add(ni);
    const local = trs(nodes[ni]);
    if (!local) return 'bad node';
    const m = mul(parent, local);
    if (nodes[ni].mesh !== undefined) {
      const mesh = Number.isInteger(nodes[ni].mesh) ? meshes[nodes[ni].mesh] : undefined;
      if (!mesh) return 'bad mesh';
      const e = draw(mesh, m);
      if (e) return e;
    }
    for (const ch of arr(nodes[ni].children)) { const e = visit(ch, m, depth + 1, seen); if (e) return e; }
    return null;
  };
  const seen = new Set<number>();
  for (const ni of arr(scene?.nodes)) { const e = visit(ni, identity(), 0, seen); if (e) return fail(e); }
  if (!tris.length) return fail('no triangles');

  // The lattice starts at the lowest corner of the triangles, so a model centred on half cells still lines up.
  const min = [Infinity, Infinity, Infinity];
  for (const t of tris) for (const p of [t.a, t.b, t.c]) for (let i = 0; i < 3; i++) if (p[i] < min[i]) min[i] = p[i];
  const marks = new Map<string, number>(); // "x,y,z" -> colour 0xRRGGBB
  const order: string[] = [];
  const half = cell_m / 2;
  let samples = 0;
  for (const { a, b, c, rgb } of tris) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (!(len > 0)) continue;
    const inx = -nx / len * half, iny = -ny / len * half, inz = -nz / len * half;
    const e3 = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
    const edge = Math.max(Math.sqrt(e1[0] * e1[0] + e1[1] * e1[1] + e1[2] * e1[2]), Math.sqrt(e2[0] * e2[0] + e2[1] * e2[1] + e2[2] * e2[2]), Math.sqrt(e3[0] * e3[0] + e3[1] * e3[1] + e3[2] * e3[2]));
    const k = Math.max(1, Math.ceil(edge / half));
    samples += k * k;
    if (samples > MODEL_LIMITS.samples) return fail('too big for cell_m');
    const mark = (u: number, v: number) => {
      const px = a[0] + u * e1[0] + v * e2[0] + inx - min[0], py = a[1] + u * e1[1] + v * e2[1] + iny - min[1], pz = a[2] + u * e1[2] + v * e2[2] + inz - min[2];
      const key = `${Math.floor(px / cell_m)},${Math.floor(py / cell_m)},${Math.floor(pz / cell_m)}`;
      if (!marks.has(key)) { marks.set(key, rgb); order.push(key); }
    };
    for (let i = 0; i < k; i++) for (let j = 0; i + j < k; j++) {
      mark((i + 1 / 3) / k, (j + 1 / 3) / k);
      if (i + j < k - 1) mark((i + 2 / 3) / k, (j + 2 / 3) / k);
    }
  }
  if (!marks.size) return fail('no triangles');

  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const parsed = order.map((key) => key.split(',').map(Number));
  for (const p of parsed) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); }
  const [sx, sy, sz] = [0, 1, 2].map((i) => hi[i] - lo[i] + 1);
  if (sx > MODEL_LIMITS.axis || sy > MODEL_LIMITS.axis || sz > MODEL_LIMITS.axis) return fail('too big for cell_m');
  const cells = new Uint8Array(sx * sy * sz);
  const palette: number[] = [], slot = new Map<number, number>();
  const nearest = (rgb: number) => {
    let best = 0, bd = Infinity;
    for (let i = 0; i < palette.length; i++) {
      const p = palette[i];
      const dr = ((p >> 16) & 255) - ((rgb >> 16) & 255), dg = ((p >> 8) & 255) - ((rgb >> 8) & 255), db = (p & 255) - (rgb & 255);
      const d = dr * dr + dg * dg + db * db;
      if (d < bd) { bd = d; best = i; }
    }
    return best + 1;
  };
  order.forEach((key, n) => {
    const rgb = marks.get(key)!;
    let c = slot.get(rgb);
    if (c === undefined) {
      if (palette.length < 255) { palette.push(rgb); c = palette.length; slot.set(rgb, c); } else c = nearest(rgb);
    }
    const [x, y, z] = parsed[n];
    cells[((y - lo[1]) * sz + (z - lo[2])) * sx + (x - lo[0])] = c;
  });
  return { ok: true, grid: { sx, sy, sz, cells, palette } };
}

/** A short, language-neutral summary of a grid for tests: sizes, voxel count, an FNV-1a hash of
 *  "x,y,z,#rrggbb;" for every voxel in cell order (y, then z, then x), and the colours used. */
export function gridSummary(g: VoxelGrid, hash: (s: string) => number) {
  let text = '', count = 0;
  const used = new Set<string>();
  for (let y = 0; y < g.sy; y++) for (let z = 0; z < g.sz; z++) for (let x = 0; x < g.sx; x++) {
    const c = g.cells[(y * g.sz + z) * g.sx + x];
    if (!c) continue;
    const hex = '#' + g.palette[c - 1].toString(16).padStart(6, '0');
    text += `${x},${y},${z},${hex};`; count++; used.add(hex);
  }
  return { size: [g.sx, g.sy, g.sz], count, cells: hash(text), colors: [...used].sort() };
}
