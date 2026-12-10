// Continuum for C#: model files. Writing a voxel sculpture as .vox and .glb, and reading .vox/.glb into voxels
// (conformance section model-read). Same rules as packages/world/src/model.ts. Bytes are untrusted: caps first,
// every offset checked, an error string instead of a throw.
using System;
using System.Buffers.Binary;
using System.Collections.Generic;
using System.Linq;
using System.Text;

namespace Continuum
{
    /// <summary>A block of voxels, Y up. Cells[(y * Sz + z) * Sx + x]: 0 empty, else 1..255, a colour Palette[c - 1] as 0xRRGGBB.</summary>
    public sealed class VoxelGrid
    {
        public int Sx, Sy, Sz;
        public byte[] Cells = new byte[0];
        public List<uint> Palette = new List<uint>();
        public VoxelGrid() { }
        public VoxelGrid(int sx, int sy, int sz) { Sx = sx; Sy = sy; Sz = sz; Cells = new byte[sx * sy * sz]; }
        public byte At(int x, int y, int z) => x < 0 || y < 0 || z < 0 || x >= Sx || y >= Sy || z >= Sz ? (byte)0 : Cells[(y * Sz + z) * Sx + x];
        public void Set(int x, int y, int z, byte c) => Cells[(y * Sz + z) * Sx + x] = c;
        public bool Valid()
        {
            if (Sx <= 0 || Sy <= 0 || Sz <= 0 || Sx > 256 || Sy > 256 || Sz > 256 || Palette.Count > 255) return false;
            if (Cells.Length != Sx * Sy * Sz) return false;
            foreach (var c in Cells) if (c > Palette.Count) return false;
            return true;
        }
    }
    public sealed class ModelRead { public bool Ok; public string Error; public VoxelGrid Grid; }

    public static class Model
    {
        public const int VoxBytes = 4 << 20, GlbBytes = 16 << 20, Axis = 256, Nodes = 1024, Depth = 32, Triangles = 1000000;
        public const double Samples = 20000000;
        /// <summary>MagicaVoxel's default palette (no RGBA chunk): colour index c is entry c - 1, as 0xRRGGBB.</summary>
        public static readonly uint[] VoxDefaultPalette = { 0xffffffu, 0xffffccu, 0xffff99u, 0xffff66u, 0xffff33u, 0xffff00u, 0xffccffu, 0xffccccu, 0xffcc99u, 0xffcc66u, 0xffcc33u, 0xffcc00u, 0xff99ffu, 0xff99ccu, 0xff9999u, 0xff9966u, 0xff9933u, 0xff9900u, 0xff66ffu, 0xff66ccu, 0xff6699u, 0xff6666u, 0xff6633u, 0xff6600u, 0xff33ffu, 0xff33ccu, 0xff3399u, 0xff3366u, 0xff3333u, 0xff3300u, 0xff00ffu, 0xff00ccu, 0xff0099u, 0xff0066u, 0xff0033u, 0xff0000u, 0xccffffu, 0xccffccu, 0xccff99u, 0xccff66u, 0xccff33u, 0xccff00u, 0xccccffu, 0xccccccu, 0xcccc99u, 0xcccc66u, 0xcccc33u, 0xcccc00u, 0xcc99ffu, 0xcc99ccu, 0xcc9999u, 0xcc9966u, 0xcc9933u, 0xcc9900u, 0xcc66ffu, 0xcc66ccu, 0xcc6699u, 0xcc6666u, 0xcc6633u, 0xcc6600u, 0xcc33ffu, 0xcc33ccu, 0xcc3399u, 0xcc3366u, 0xcc3333u, 0xcc3300u, 0xcc00ffu, 0xcc00ccu, 0xcc0099u, 0xcc0066u, 0xcc0033u, 0xcc0000u, 0x99ffffu, 0x99ffccu, 0x99ff99u, 0x99ff66u, 0x99ff33u, 0x99ff00u, 0x99ccffu, 0x99ccccu, 0x99cc99u, 0x99cc66u, 0x99cc33u, 0x99cc00u, 0x9999ffu, 0x9999ccu, 0x999999u, 0x999966u, 0x999933u, 0x999900u, 0x9966ffu, 0x9966ccu, 0x996699u, 0x996666u, 0x996633u, 0x996600u, 0x9933ffu, 0x9933ccu, 0x993399u, 0x993366u, 0x993333u, 0x993300u, 0x9900ffu, 0x9900ccu, 0x990099u, 0x990066u, 0x990033u, 0x990000u, 0x66ffffu, 0x66ffccu, 0x66ff99u, 0x66ff66u, 0x66ff33u, 0x66ff00u, 0x66ccffu, 0x66ccccu, 0x66cc99u, 0x66cc66u, 0x66cc33u, 0x66cc00u, 0x6699ffu, 0x6699ccu, 0x669999u, 0x669966u, 0x669933u, 0x669900u, 0x6666ffu, 0x6666ccu, 0x666699u, 0x666666u, 0x666633u, 0x666600u, 0x6633ffu, 0x6633ccu, 0x663399u, 0x663366u, 0x663333u, 0x663300u, 0x6600ffu, 0x6600ccu, 0x660099u, 0x660066u, 0x660033u, 0x660000u, 0x33ffffu, 0x33ffccu, 0x33ff99u, 0x33ff66u, 0x33ff33u, 0x33ff00u, 0x33ccffu, 0x33ccccu, 0x33cc99u, 0x33cc66u, 0x33cc33u, 0x33cc00u, 0x3399ffu, 0x3399ccu, 0x339999u, 0x339966u, 0x339933u, 0x339900u, 0x3366ffu, 0x3366ccu, 0x336699u, 0x336666u, 0x336633u, 0x336600u, 0x3333ffu, 0x3333ccu, 0x333399u, 0x333366u, 0x333333u, 0x333300u, 0x3300ffu, 0x3300ccu, 0x330099u, 0x330066u, 0x330033u, 0x330000u, 0x00ffffu, 0x00ffccu, 0x00ff99u, 0x00ff66u, 0x00ff33u, 0x00ff00u, 0x00ccffu, 0x00ccccu, 0x00cc99u, 0x00cc66u, 0x00cc33u, 0x00cc00u, 0x0099ffu, 0x0099ccu, 0x009999u, 0x009966u, 0x009933u, 0x009900u, 0x0066ffu, 0x0066ccu, 0x006699u, 0x006666u, 0x006633u, 0x006600u, 0x0033ffu, 0x0033ccu, 0x003399u, 0x003366u, 0x003333u, 0x003300u, 0x0000ffu, 0x0000ccu, 0x000099u, 0x000066u, 0x000033u, 0xee0000u, 0xdd0000u, 0xbb0000u, 0xaa0000u, 0x880000u, 0x770000u, 0x550000u, 0x440000u, 0x220000u, 0x110000u, 0x00ee00u, 0x00dd00u, 0x00bb00u, 0x00aa00u, 0x008800u, 0x007700u, 0x005500u, 0x004400u, 0x002200u, 0x001100u, 0x0000eeu, 0x0000ddu, 0x0000bbu, 0x0000aau, 0x000088u, 0x000077u, 0x000055u, 0x000044u, 0x000022u, 0x000011u, 0xeeeeeeu, 0xddddddu, 0xbbbbbbu, 0xaaaaaau, 0x888888u, 0x777777u, 0x555555u, 0x444444u, 0x222222u, 0x111111u };
        public static string HexColor(uint rgb) => "#" + (rgb & 0xffffff).ToString("x6");

        // ---- write
        static void Put32(List<byte> o, uint v) { for (int i = 0; i < 4; i++) o.Add((byte)((v >> (8 * i)) & 0xff)); }
        static void PutF(List<byte> o, float f) => Put32(o, (uint)BitConverter.SingleToInt32Bits(f));
        static void PutId(List<byte> o, string id) { foreach (char c in id) o.Add((byte)c); }
        static float SrgbToLinear(float c) => c <= 0.04045f ? c / 12.92f : MathF.Pow((c + 0.055f) / 1.055f, 2.4f);

        /// <summary>MagicaVoxel .vox (version 150), written Z up: (x, y, z) -> (x, sz - 1 - z, y). The model component then says "up": "z". Null if the grid isn't valid.</summary>
        public static byte[] WriteVox(VoxelGrid g)
        {
            if (!g.Valid()) return null;
            var xyzi = new List<byte>(); uint n = 0;
            for (int y = 0; y < g.Sy; y++) for (int z = 0; z < g.Sz; z++) for (int x = 0; x < g.Sx; x++)
                    {
                        byte c = g.At(x, y, z); if (c == 0) continue;
                        xyzi.Add((byte)x); xyzi.Add((byte)(g.Sz - 1 - z)); xyzi.Add((byte)y); xyzi.Add(c); n++;
                    }
            List<byte> Chunk(string id, List<byte> content) { var o = new List<byte>(); PutId(o, id); Put32(o, (uint)content.Count); Put32(o, 0); o.AddRange(content); return o; }
            var size = new List<byte>(); Put32(size, (uint)g.Sx); Put32(size, (uint)g.Sz); Put32(size, (uint)g.Sy);
            var ix = new List<byte>(); Put32(ix, n); ix.AddRange(xyzi);
            var rgba = new List<byte>();
            for (int i = 0; i < 256; i++) { uint c = i < g.Palette.Count ? g.Palette[i] : 0; rgba.Add((byte)(c >> 16)); rgba.Add((byte)(c >> 8)); rgba.Add((byte)c); rgba.Add((byte)(i < g.Palette.Count ? 255 : 0)); }
            var children = new List<byte>(); children.AddRange(Chunk("SIZE", size)); children.AddRange(Chunk("XYZI", ix)); children.AddRange(Chunk("RGBA", rgba));
            var outp = new List<byte>(); PutId(outp, "VOX "); Put32(outp, 150); PutId(outp, "MAIN"); Put32(outp, 0); Put32(outp, (uint)children.Count); outp.AddRange(children);
            return outp.ToArray();
        }

        /// <summary>glTF 2.0 binary: one mesh of the grid's outside faces, vertex colours (linear), metres, Y up, origin at the middle of the bottom. Null if invalid or empty.</summary>
        public static byte[] WriteGlb(VoxelGrid g, float cellM)
        {
            if (!g.Valid() || !(cellM > 0)) return null;
            var pos = new List<float>(); var nrm = new List<float>(); var col = new List<float>(); var idx = new List<uint>();
            int[][] dirs = { new[] { 1, 0, 0 }, new[] { -1, 0, 0 }, new[] { 0, 1, 0 }, new[] { 0, -1, 0 }, new[] { 0, 0, 1 }, new[] { 0, 0, -1 } };
            float[] lo = { 1e30f, 1e30f, 1e30f }, hi = { -1e30f, -1e30f, -1e30f };
            float ox = g.Sx * 0.5f, oz = g.Sz * 0.5f;
            for (int y = 0; y < g.Sy; y++) for (int z = 0; z < g.Sz; z++) for (int x = 0; x < g.Sx; x++)
                    {
                        byte c = g.At(x, y, z); if (c == 0) continue;
                        uint rgb = g.Palette[c - 1];
                        float cr = SrgbToLinear(((rgb >> 16) & 0xff) / 255f), cg = SrgbToLinear(((rgb >> 8) & 0xff) / 255f), cb = SrgbToLinear((rgb & 0xff) / 255f);
                        foreach (var d in dirs)
                        {
                            if (g.At(x + d[0], y + d[1], z + d[2]) != 0) continue;
                            int axis = d[0] != 0 ? 0 : d[1] != 0 ? 1 : 2, sign = d[0] + d[1] + d[2];
                            int u = (axis + 1) % 3, v = (axis + 2) % 3;
                            if (sign < 0) { int t = u; u = v; v = t; }
                            float[] bse = { x, y, z };
                            if (sign > 0) bse[axis] += 1;
                            uint first = (uint)(pos.Count / 3);
                            for (int k = 0; k < 4; k++)
                            {
                                float[] p = { bse[0], bse[1], bse[2] };
                                if (k == 1 || k == 2) p[u] += 1;
                                if (k == 2 || k == 3) p[v] += 1;
                                float[] w = { (p[0] - ox) * cellM, p[1] * cellM, (p[2] - oz) * cellM };
                                for (int i = 0; i < 3; i++) { pos.Add(w[i]); lo[i] = Math.Min(lo[i], w[i]); hi[i] = Math.Max(hi[i], w[i]); nrm.Add(d[i]); }
                                col.Add(cr); col.Add(cg); col.Add(cb);
                            }
                            foreach (uint k in new uint[] { 0, 1, 2, 0, 2, 3 }) idx.Add(first + k);
                        }
                    }
            if (idx.Count == 0) return null;
            var bin = new List<byte>();
            foreach (var f in pos) PutF(bin, f);
            int nrmOff = bin.Count; foreach (var f in nrm) PutF(bin, f);
            int colOff = bin.Count; foreach (var f in col) PutF(bin, f);
            int idxOff = bin.Count; foreach (var i in idx) Put32(bin, i);
            int verts = pos.Count / 3;
            Json View(int off, int len, int target) => Json.Object().Set("buffer", 0).Set("byteOffset", off).Set("byteLength", len).Set("target", target);
            Json Acc(int v, int type, int count, string t) => Json.Object().Set("bufferView", v).Set("componentType", type).Set("count", count).Set("type", t);
            var posAcc = Acc(0, 5126, verts, "VEC3").Set("min", Json.Array(new Json[] { (double)lo[0], (double)lo[1], (double)lo[2] })).Set("max", Json.Array(new Json[] { (double)hi[0], (double)hi[1], (double)hi[2] }));
            var gltf = Json.Object()
                .Set("asset", Json.Object().Set("version", "2.0").Set("generator", "Continuum C#"))
                .Set("scene", 0).Set("scenes", Json.Array(new[] { Json.Object().Set("nodes", Json.Array(new Json[] { 0 })) }))
                .Set("nodes", Json.Array(new[] { Json.Object().Set("mesh", 0) }))
                .Set("meshes", Json.Array(new[] { Json.Object().Set("primitives", Json.Array(new[] { Json.Object().Set("attributes", Json.Object().Set("POSITION", 0).Set("NORMAL", 1).Set("COLOR_0", 2)).Set("indices", 3).Set("material", 0) })) }))
                .Set("materials", Json.Array(new[] { Json.Object().Set("pbrMetallicRoughness", Json.Object().Set("baseColorFactor", Json.Array(new Json[] { 1, 1, 1, 1 })).Set("metallicFactor", 0).Set("roughnessFactor", 1)) }))
                .Set("buffers", Json.Array(new[] { Json.Object().Set("byteLength", bin.Count) }))
                .Set("bufferViews", Json.Array(new[] { View(0, nrmOff, 34962), View(nrmOff, colOff - nrmOff, 34962), View(colOff, idxOff - colOff, 34962), View(idxOff, bin.Count - idxOff, 34963) }))
                .Set("accessors", Json.Array(new[] { posAcc, Acc(1, 5126, verts, "VEC3"), Acc(2, 5126, verts, "VEC3"), Acc(3, 5125, idx.Count, "SCALAR") }));
            var js = new List<byte>(Encoding.UTF8.GetBytes(gltf.Stringify()));
            while (js.Count % 4 != 0) js.Add((byte)' ');
            while (bin.Count % 4 != 0) bin.Add(0);
            var outp = new List<byte>(); PutId(outp, "glTF"); Put32(outp, 2); Put32(outp, (uint)(12 + 8 + js.Count + 8 + bin.Count));
            Put32(outp, (uint)js.Count); PutId(outp, "JSON"); outp.AddRange(js);
            Put32(outp, (uint)bin.Count); PutId(outp, "BIN"); outp.Add(0); outp.AddRange(bin);
            return outp.ToArray();
        }

        // ---- read
        static ModelRead Fail(string e) => new ModelRead { Ok = false, Error = e };
        static uint Get32(byte[] b, long o) => BinaryPrimitives.ReadUInt32LittleEndian(new ReadOnlySpan<byte>(b, (int)o, 4));
        static string Id(byte[] b, long o) => Encoding.ASCII.GetString(b, (int)o, 4);

        /// <summary>Read the first model of a .vox file into a Y-up grid. up: the file's up axis ("y" default; "z" for MagicaVoxel's own: file (x, y, z) of size (X, Y, Z) -> grid (x, z, Y - 1 - y)).</summary>
        public static ModelRead ReadVox(byte[] b, string up = "y")
        {
            if (b == null || b.Length > VoxBytes) return Fail("too big");
            if (b.Length < 20 || Id(b, 0) != "VOX " || Id(b, 8) != "MAIN") return Fail("not a vox file");
            bool hasSize = false, hasVox = false; uint[] size = new uint[3]; long voxAt = 0; uint count = 0; long rgba = -1;
            for (long o = 20; o < b.Length;)
            {
                if (o + 12 > b.Length) return Fail("truncated");
                ulong n = Get32(b, o + 4), m = Get32(b, o + 8); long body = o + 12;
                if ((ulong)body + n + m > (ulong)b.Length) return Fail("truncated");
                string kind = Id(b, o);
                if (kind == "SIZE" && !hasSize) { if (n < 12) return Fail("truncated"); for (int i = 0; i < 3; i++) size[i] = Get32(b, body + 4 * i); hasSize = true; }
                else if (kind == "XYZI" && hasSize && !hasVox) { if (n < 4) return Fail("truncated"); count = Get32(b, body); if (count > (n - 4) / 4.0) return Fail("truncated"); voxAt = body + 4; hasVox = true; }
                else if (kind == "RGBA" && rgba < 0) { if (n < 1024) return Fail("truncated"); rgba = body; }
                o = (long)((ulong)body + n + m);
            }
            if (!hasSize || !hasVox) return Fail("no model");
            foreach (var s in size) if (s < 1 || s > Axis) return Fail("size out of range");
            bool zUp = up == "z";
            int X = (int)size[0], Y = (int)size[1], Z = (int)size[2];
            var g = new VoxelGrid(X, zUp ? Z : Y, zUp ? Y : Z);
            for (uint i = 0; i < count; i++)
            {
                long p = voxAt + 4L * i;
                int x = b[p], y = b[p + 1], z = b[p + 2]; byte c = b[p + 3];
                if (x >= X || y >= Y || z >= Z) return Fail("voxel outside size");
                if (c == 0) continue;
                g.Set(x, zUp ? z : y, zUp ? Y - 1 - y : z, c);
            }
            if (rgba < 0) g.Palette = VoxDefaultPalette.ToList();
            else for (int i = 0; i < 255; i++) { long p = rgba + 4 * i; g.Palette.Add(((uint)b[p] << 16) | ((uint)b[p + 1] << 8) | b[p + 2]); }
            return new ModelRead { Ok = true, Grid = g };
        }

        static double[] MatMul(double[] a, double[] b)
        {
            var r = new double[16];
            for (int c = 0; c < 4; c++) for (int row = 0; row < 4; row++) { double s = 0; for (int k = 0; k < 4; k++) s += a[k * 4 + row] * b[c * 4 + k]; r[c * 4 + row] = s; }
            return r;
        }
        static bool Finite(double d) => !double.IsNaN(d) && !double.IsInfinity(d);
        static double[] NumList(Json v, int n, double[] d)
        {
            if (v == null) return d;
            if (!v.IsArray || v.Items.Count != n) return null;
            var o = new double[n];
            for (int i = 0; i < n; i++) { var x = v.Items[i]; if (!x.IsNumber || !Finite(x.Number)) return null; o[i] = x.Number; }
            return o;
        }
        static double[] NodeMatrix(Json node)
        {
            if (node.Has("matrix")) return NumList(node.Get("matrix"), 16, null);
            var t = NumList(node.Get("translation"), 3, new double[] { 0, 0, 0 }); var q = NumList(node.Get("rotation"), 4, new double[] { 0, 0, 0, 1 }); var s = NumList(node.Get("scale"), 3, new double[] { 1, 1, 1 });
            if (t == null || q == null || s == null) return null;
            double x = q[0], y = q[1], z = q[2], w = q[3];
            double[] r = { 1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, 0, 0, 0, 1 };
            return new[] { r[0] * s[0], r[1] * s[0], r[2] * s[0], 0, r[4] * s[1], r[5] * s[1], r[6] * s[1], 0, r[8] * s[2], r[9] * s[2], r[10] * s[2], 0, t[0], t[1], t[2], 1 };
        }
        static int ToSrgb8(double c)
        {
            double v = c <= 0 ? 0 : c >= 1 ? 1 : c <= 0.0031308 ? 12.92 * c : 1.055 * Math.Pow(c, 1 / 2.4) - 0.055;
            return (int)Math.Floor(v * 255 + 0.5);
        }
        static bool Index(Json v, int count, out int i)
        {
            i = -1;
            if (v == null || !v.IsInteger || v.Number < 0 || v.Number >= count) return false;
            i = (int)v.Number; return true;
        }
        static bool NonNegInt(Json v, double d, out double o)
        {
            if (v == null) { o = d; return d >= 0; }
            o = 0;
            if (!v.IsInteger || v.Number < 0) return false;
            o = v.Number; return true;
        }
        sealed class Acc
        {
            public int Count, Comps, Type, Size; public long Base, Stride; public byte[] Bin;
            public double Get(long k, int c)
            {
                long p = Base + k * Stride + (long)c * Size;
                var s = new ReadOnlySpan<byte>(Bin, (int)p, Size);
                switch (Type)
                {
                    case 5126: return BitConverter.Int32BitsToSingle(BinaryPrimitives.ReadInt32LittleEndian(s));
                    case 5125: return BinaryPrimitives.ReadUInt32LittleEndian(s);
                    case 5123: return BinaryPrimitives.ReadUInt16LittleEndian(s);
                    case 5121: return s[0];
                    case 5122: return BinaryPrimitives.ReadInt16LittleEndian(s);
                    default: return (sbyte)s[0];
                }
            }
        }
        sealed class Tri { public double[] A, B, C; public uint Rgb; }

        /// <summary>Turn a .glb into voxels, cellM metres per cell (see packages/world/src/model.ts glbToVoxels for the exact rule). Textures are not read.</summary>
        public static ModelRead GlbToVoxels(byte[] b, double cellM)
        {
            if (!(cellM > 0 && Finite(cellM))) return Fail("bad cell size");
            if (b == null || b.Length > GlbBytes) return Fail("too big");
            if (b.Length < 20 || Id(b, 0) != "glTF") return Fail("not a glb file");
            if (Get32(b, 4) != 2) return Fail("not glTF 2");
            if (Get32(b, 8) != (uint)b.Length) return Fail("length mismatch");
            long jlen = Get32(b, 12);
            if (Get32(b, 16) != 0x4e4f534au || 20 + jlen > b.Length) return Fail("bad json chunk");
            Json gl;
            try { gl = Json.Parse(new UTF8Encoding(false, true).GetString(b, 20, (int)jlen)); } catch (Exception) { return Fail("bad json chunk"); }
            if (!gl.IsObject) return Fail("bad json chunk");
            byte[] bin = null;
            long bo = 20 + jlen;
            if (bo + 8 <= b.Length)
            {
                long blen = Get32(b, bo);
                if (Get32(b, bo + 4) != 0x004e4942u || bo + 8 + blen > b.Length) return Fail("bad bin chunk");
                bin = new byte[blen]; Array.Copy(b, bo + 8, bin, 0, blen);
            }
            var accessors = gl["accessors"].Items; var views = gl["bufferViews"].Items; var buffers = gl["buffers"].Items;
            var meshes = gl["meshes"].Items; var nodes = gl["nodes"].Items; var materials = gl["materials"].Items;
            if (nodes.Count > Nodes) return Fail("too many nodes");
            string Reader(Json iv, out Acc acc)
            {
                acc = null;
                if (!Index(iv, accessors.Count, out int ai) || !accessors[ai].IsObject) return "bad accessor";
                var a = accessors[ai];
                if (a.Has("sparse")) return "sparse accessors not supported";
                string t = a["type"].Str();
                int comps = t == "SCALAR" ? 1 : t == "VEC2" ? 2 : t == "VEC3" ? 3 : t == "VEC4" ? 4 : 0;
                double ct = a["componentType"].Num(-1);
                int size = ct == 5120 || ct == 5121 ? 1 : ct == 5122 || ct == 5123 ? 2 : ct == 5125 || ct == 5126 ? 4 : 0;
                if (comps == 0 || size == 0 || !a.Has("count") || !NonNegInt(a.Get("count"), 0, out double count)) return "bad accessor";
                if (!Index(a.Get("bufferView"), views.Count, out int vi) || !views[vi].IsObject) return "bad accessor";
                var v = views[vi];
                bool hasBuf = Index(v.Get("buffer"), buffers.Count, out int bi);
                if (!hasBuf || bi != 0 || buffers[bi].Has("uri") || bin == null) return "external buffers not supported";
                if (!NonNegInt(v.Get("byteOffset"), 0, out double vo) || !v.Has("byteLength") || !NonNegInt(v.Get("byteLength"), 0, out double vl) || !NonNegInt(a.Get("byteOffset"), 0, out double ao) || vo + vl > bin.Length) return "bad accessor";
                double elem = comps * size;
                if (!NonNegInt(v.Get("byteStride"), elem, out double stride) || stride < elem) return "bad accessor";
                if (count > 0 && ao + stride * (count - 1) + elem > vl) return "bad accessor";
                acc = new Acc { Count = (int)count, Comps = comps, Type = (int)ct, Size = size, Base = (long)(vo + ao), Stride = (long)stride, Bin = bin };
                return null;
            }
            var tris = new List<Tri>();
            string Draw(Json mesh, double[] m)
            {
                foreach (var prim in mesh["primitives"].Items)
                {
                    if (!prim.IsObject) return "bad mesh";
                    var mode = prim.Get("mode");
                    if ((mode == null ? 4 : mode.Num(-1)) != 4) continue;
                    var attrs = prim["attributes"];
                    string e = Reader(attrs.Get("POSITION"), out var pos);
                    if (e != null) return e;
                    if (pos.Type != 5126 || pos.Comps != 3) return "bad accessor";
                    Acc col = null;
                    if (attrs.Has("COLOR_0"))
                    {
                        e = Reader(attrs.Get("COLOR_0"), out col); if (e != null) return e;
                        if ((col.Type != 5126 && col.Type != 5121 && col.Type != 5123) || col.Comps < 3 || col.Count < pos.Count) return "bad accessor";
                    }
                    Acc idx = null;
                    if (prim.Has("indices"))
                    {
                        e = Reader(prim.Get("indices"), out idx); if (e != null) return e;
                        if ((idx.Type != 5121 && idx.Type != 5123 && idx.Type != 5125) || idx.Comps != 1) return "bad accessor";
                    }
                    double[] factor = { 1, 1, 1, 1 };
                    if (Index(prim.Get("material"), materials.Count, out int mi))
                    {
                        var f = materials[mi]["pbrMetallicRoughness"].Get("baseColorFactor");
                        var fl = f == null ? null : NumList(f, 4, null);
                        if (fl != null) factor = fl;
                    }
                    int n = idx != null ? idx.Count : pos.Count;
                    double[] Vert(int k)
                    {
                        double i = idx != null ? idx.Get(k, 0) : k;
                        if (i >= pos.Count) return null;
                        long ii = (long)i;
                        double x = pos.Get(ii, 0), y = pos.Get(ii, 1), z = pos.Get(ii, 2);
                        return new[] { m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], i };
                    }
                    uint Colour(long i)
                    {
                        double Norm(int c) => col == null ? 1.0 : col.Type == 5126 ? col.Get(i, c) : col.Type == 5121 ? col.Get(i, c) / 255 : col.Get(i, c) / 65535;
                        return ((uint)ToSrgb8(Norm(0) * factor[0]) << 16) | ((uint)ToSrgb8(Norm(1) * factor[1]) << 8) | (uint)ToSrgb8(Norm(2) * factor[2]);
                    }
                    for (int t = 0; t + 2 < n; t += 3)
                    {
                        if (tris.Count >= Triangles) return "too many triangles";
                        var a = Vert(t); var b2 = Vert(t + 1); var c = Vert(t + 2);
                        if (a == null || b2 == null || c == null) return "index out of range";
                        if (!a.Concat(b2).Concat(c).All(Finite)) return "bad position";
                        tris.Add(new Tri { A = a, B = b2, C = c, Rgb = Colour((long)a[3]) });
                    }
                }
                return null;
            }
            var seen = new bool[nodes.Count];
            string Visit(Json nv, double[] parent, int depth)
            {
                if (!Index(nv, nodes.Count, out int ni) || !nodes[ni].IsObject || seen[ni]) return "bad node";
                if (depth > Depth) return "nodes too deep";
                seen[ni] = true;
                var local = NodeMatrix(nodes[ni]);
                if (local == null) return "bad node";
                var m = MatMul(parent, local);
                if (nodes[ni].Has("mesh"))
                {
                    if (!Index(nodes[ni].Get("mesh"), meshes.Count, out int mi)) return "bad mesh";
                    var e = Draw(meshes[mi], m); if (e != null) return e;
                }
                foreach (var ch in nodes[ni]["children"].Items) { var e = Visit(ch, m, depth + 1); if (e != null) return e; }
                return null;
            }
            var scenes = gl["scenes"].Items;
            int si = 0; { var s = gl.Get("scene"); if (s != null && s.IsInteger) si = s.Number < 0 || s.Number > int.MaxValue ? int.MaxValue : (int)s.Number; }
            var id = new double[] { 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 };
            if (si < scenes.Count) foreach (var ni in scenes[si]["nodes"].Items) { var e = Visit(ni, id, 0); if (e != null) return Fail(e); }
            if (tris.Count == 0) return Fail("no triangles");

            double[] lo = { double.PositiveInfinity, double.PositiveInfinity, double.PositiveInfinity };
            foreach (var t in tris) foreach (var p in new[] { t.A, t.B, t.C }) for (int i = 0; i < 3; i++) if (p[i] < lo[i]) lo[i] = p[i];
            var marks = new Dictionary<(long, long, long), uint>(); var order = new List<(long, long, long)>();
            double half = cellM / 2, samples = 0;
            foreach (var t in tris)
            {
                double[] a = t.A, b2 = t.B, c = t.C;
                double[] e1 = { b2[0] - a[0], b2[1] - a[1], b2[2] - a[2] }, e2 = { c[0] - a[0], c[1] - a[1], c[2] - a[2] };
                double nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
                double len = Math.Sqrt(nx * nx + ny * ny + nz * nz);
                if (!(len > 0)) continue;
                double inx = -nx / len * half, iny = -ny / len * half, inz = -nz / len * half;
                double[] e3 = { c[0] - b2[0], c[1] - b2[1], c[2] - b2[2] };
                double edge = Math.Max(Math.Sqrt(e1[0] * e1[0] + e1[1] * e1[1] + e1[2] * e1[2]), Math.Max(Math.Sqrt(e2[0] * e2[0] + e2[1] * e2[1] + e2[2] * e2[2]), Math.Sqrt(e3[0] * e3[0] + e3[1] * e3[1] + e3[2] * e3[2])));
                double kd = Math.Max(1.0, Math.Ceiling(edge / half));
                samples += kd * kd;
                if (samples > Samples) return Fail("too big for cell_m");
                long k = (long)kd;
                void Mark(double u, double v)
                {
                    double px = a[0] + u * e1[0] + v * e2[0] + inx - lo[0], py = a[1] + u * e1[1] + v * e2[1] + iny - lo[1], pz = a[2] + u * e1[2] + v * e2[2] + inz - lo[2];
                    var key = ((long)Math.Floor(px / cellM), (long)Math.Floor(py / cellM), (long)Math.Floor(pz / cellM));
                    if (!marks.ContainsKey(key)) { marks[key] = t.Rgb; order.Add(key); }
                }
                for (long i = 0; i < k; i++) for (long j = 0; i + j < k; j++)
                    {
                        Mark((i + 1.0 / 3) / k, (j + 1.0 / 3) / k);
                        if (i + j < k - 1) Mark((i + 2.0 / 3) / k, (j + 2.0 / 3) / k);
                    }
            }
            if (marks.Count == 0) return Fail("no triangles");
            long[] mn = { long.MaxValue, long.MaxValue, long.MaxValue }, mx = { long.MinValue, long.MinValue, long.MinValue };
            foreach (var p in order) { long[] q = { p.Item1, p.Item2, p.Item3 }; for (int i = 0; i < 3; i++) { mn[i] = Math.Min(mn[i], q[i]); mx[i] = Math.Max(mx[i], q[i]); } }
            for (int i = 0; i < 3; i++) if (mx[i] - mn[i] + 1 > Axis) return Fail("too big for cell_m");
            var g = new VoxelGrid((int)(mx[0] - mn[0] + 1), (int)(mx[1] - mn[1] + 1), (int)(mx[2] - mn[2] + 1));
            var slot = new Dictionary<uint, byte>();
            foreach (var p in order)
            {
                uint rgb = marks[p]; byte c;
                if (slot.TryGetValue(rgb, out var s)) c = s;
                else if (g.Palette.Count < 255) { g.Palette.Add(rgb); c = (byte)g.Palette.Count; slot[rgb] = c; }
                else
                {
                    int best = 0; long bd = long.MaxValue;
                    for (int i = 0; i < g.Palette.Count; i++)
                    {
                        long dr = (long)((g.Palette[i] >> 16) & 255) - ((rgb >> 16) & 255), dg = (long)((g.Palette[i] >> 8) & 255) - ((rgb >> 8) & 255), db = (long)(g.Palette[i] & 255) - (rgb & 255);
                        long d = dr * dr + dg * dg + db * db; if (d < bd) { bd = d; best = i; }
                    }
                    c = (byte)(best + 1);
                }
                g.Set((int)(p.Item1 - mn[0]), (int)(p.Item2 - mn[1]), (int)(p.Item3 - mn[2]), c);
            }
            return new ModelRead { Ok = true, Grid = g };
        }
    }
}
