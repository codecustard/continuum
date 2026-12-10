// Continuum for C#: Ed25519 (RFC 8032) sign and verify, base64url. No dependency: written after TweetNaCl's
// public-domain layout (16-bit limbs, constant-time ladder), SHA-512 from System.Security.Cryptography.
// Same as the C++ header; checked against the ed25519 conformance cases and Node's crypto.
using System;
using System.Security.Cryptography;
using System.Text;

namespace Continuum
{
    public static class Ed25519
    {
        static readonly long[] D = { 0x78a3, 0x1359, 0x4dca, 0x75eb, 0xd8ab, 0x4141, 0x0a4d, 0x0070, 0xe898, 0x7779, 0x4079, 0x8cc7, 0xfe73, 0x2b6f, 0x6cee, 0x5203 };
        static readonly long[] D2 = { 0xf159, 0x26b2, 0x9b94, 0xebd6, 0xb156, 0x8283, 0x149a, 0x00e0, 0xd130, 0xeef3, 0x80f2, 0x198e, 0xfce7, 0x56df, 0xd9dc, 0x2406 };
        static readonly long[] X = { 0xd51a, 0x8f25, 0x2d60, 0xc956, 0xa7b2, 0x9525, 0xc760, 0x692c, 0xdc5c, 0xfdd6, 0xe231, 0xc0a4, 0x53fe, 0xcd6e, 0x36d3, 0x2169 };
        static readonly long[] Y = { 0x6658, 0x6666, 0x6666, 0x6666, 0x6666, 0x6666, 0x6666, 0x6666, 0x6666, 0x6666, 0x6666, 0x6666, 0x6666, 0x6666, 0x6666, 0x6666 };
        static readonly long[] I = { 0xa0b0, 0x4a0e, 0x1b27, 0xc4ee, 0xe478, 0xad2f, 0x1806, 0x2f43, 0xd7a7, 0x3dfb, 0x0099, 0x2b4d, 0xdf0b, 0x4fc1, 0x2480, 0x2b83 };
        static readonly long[] L = { 0xed, 0xd3, 0xf5, 0x5c, 0x1a, 0x63, 0x12, 0x58, 0xd6, 0x9c, 0xf7, 0xa2, 0xde, 0xf9, 0xde, 0x14, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x10 };
        static long[] Gf(long v = 0) { var g = new long[16]; g[0] = v; return g; }
        static long[] Copy(long[] a) => (long[])a.Clone();

        static void Car(long[] o)
        {
            for (int i = 0; i < 16; i++)
            {
                o[i] += 1L << 16;
                long c = o[i] >> 16;
                o[(i + 1) * (i < 15 ? 1 : 0)] += c - 1 + 37 * (c - 1) * (i == 15 ? 1 : 0);
                o[i] -= c * 65536;
            }
        }
        static void Sel(long[] p, long[] q, int b) { long c = ~(b - 1L); for (int i = 0; i < 16; i++) { long t = c & (p[i] ^ q[i]); p[i] ^= t; q[i] ^= t; } }
        static void Pack(byte[] o, int off, long[] n)
        {
            var m = new long[16]; var t = Copy(n);
            Car(t); Car(t); Car(t);
            for (int j = 0; j < 2; j++)
            {
                m[0] = t[0] - 0xffed;
                for (int i = 1; i < 15; i++) { m[i] = t[i] - 0xffff - ((m[i - 1] >> 16) & 1); m[i - 1] &= 0xffff; }
                m[15] = t[15] - 0x7fff - ((m[14] >> 16) & 1);
                int b = (int)((m[15] >> 16) & 1);
                m[14] &= 0xffff;
                Sel(t, m, 1 - b);
            }
            for (int i = 0; i < 16; i++) { o[off + 2 * i] = (byte)(t[i] & 0xff); o[off + 2 * i + 1] = (byte)(t[i] >> 8); }
        }
        static bool Neq(long[] a, long[] b) { var c = new byte[32]; var d = new byte[32]; Pack(c, 0, a); Pack(d, 0, b); int r = 0; for (int i = 0; i < 32; i++) r |= c[i] ^ d[i]; return r != 0; }
        static int Par(long[] a) { var d = new byte[32]; Pack(d, 0, a); return d[0] & 1; }
        static void Unpack(long[] o, byte[] n, int off) { for (int i = 0; i < 16; i++) o[i] = n[off + 2 * i] + ((long)n[off + 2 * i + 1] << 8); o[15] &= 0x7fff; }
        static void A(long[] o, long[] a, long[] b) { for (int i = 0; i < 16; i++) o[i] = a[i] + b[i]; }
        static void Z(long[] o, long[] a, long[] b) { for (int i = 0; i < 16; i++) o[i] = a[i] - b[i]; }
        static void M(long[] o, long[] a, long[] b)
        {
            var t = new long[31];
            for (int i = 0; i < 16; i++) for (int j = 0; j < 16; j++) t[i + j] += a[i] * b[j];
            for (int i = 0; i < 15; i++) t[i] += 38 * t[i + 16];
            for (int i = 0; i < 16; i++) o[i] = t[i];
            Car(o); Car(o);
        }
        static void S(long[] o, long[] a) => M(o, a, a);
        static void Inv(long[] o, long[] i) { var c = Copy(i); for (int a = 253; a >= 0; a--) { S(c, c); if (a != 2 && a != 4) M(c, c, i); } Array.Copy(c, o, 16); }
        static void Pow2523(long[] o, long[] i) { var c = Copy(i); for (int a = 250; a >= 0; a--) { S(c, c); if (a != 1) M(c, c, i); } Array.Copy(c, o, 16); }
        static long[][] Pt() => new[] { Gf(), Gf(), Gf(), Gf() };
        static void Add(long[][] p, long[][] q)
        {
            long[] a = Gf(), b = Gf(), c = Gf(), d = Gf(), t = Gf(), e = Gf(), f = Gf(), g = Gf(), h = Gf();
            Z(a, p[1], p[0]); Z(t, q[1], q[0]); M(a, a, t);
            A(b, p[0], p[1]); A(t, q[0], q[1]); M(b, b, t);
            M(c, p[3], q[3]); M(c, c, D2);
            M(d, p[2], q[2]); A(d, d, d);
            Z(e, b, a); Z(f, d, c); A(g, d, c); A(h, b, a);
            M(p[0], e, f); M(p[1], h, g); M(p[2], g, f); M(p[3], e, h);
        }
        static void Cswap(long[][] p, long[][] q, int b) { for (int i = 0; i < 4; i++) Sel(p[i], q[i], b); }
        static void PackPt(byte[] r, int off, long[][] p) { long[] tx = Gf(), ty = Gf(), zi = Gf(); Inv(zi, p[2]); M(tx, p[0], zi); M(ty, p[1], zi); Pack(r, off, ty); r[off + 31] ^= (byte)(Par(tx) << 7); }
        static void ScalarMult(long[][] p, long[][] q, byte[] s, int off)
        {
            p[0] = Gf(); p[1] = Gf(1); p[2] = Gf(1); p[3] = Gf();
            for (int i = 255; i >= 0; --i) { int b = (s[off + i / 8] >> (i & 7)) & 1; Cswap(p, q, b); Add(q, p); Add(p, p); Cswap(p, q, b); }
        }
        static void ScalarBase(long[][] p, byte[] s, int off) { var q = Pt(); q[0] = Copy(X); q[1] = Copy(Y); q[2] = Gf(1); M(q[3], X, Y); ScalarMult(p, q, s, off); }
        static void ModL(byte[] r, int off, long[] x)
        {
            long carry; int i, j;
            for (i = 63; i >= 32; --i)
            {
                carry = 0;
                for (j = i - 32; j < i - 12; ++j) { x[j] += carry - 16 * x[i] * L[j - (i - 32)]; carry = (x[j] + 128) >> 8; x[j] -= carry * 256; }
                x[j] += carry; x[i] = 0;
            }
            carry = 0;
            for (j = 0; j < 32; j++) { x[j] += carry - (x[31] >> 4) * L[j]; carry = x[j] >> 8; x[j] &= 255; }
            for (j = 0; j < 32; j++) x[j] -= carry * L[j];
            for (i = 0; i < 32; i++) { x[i + 1] += x[i] >> 8; r[off + i] = (byte)(x[i] & 255); }
        }
        static void Reduce(byte[] r) { var x = new long[64]; for (int i = 0; i < 64; i++) x[i] = r[i]; Array.Clear(r, 0, 64); ModL(r, 0, x); }
        static bool UnpackNeg(long[][] r, byte[] p)
        {
            long[] t = Gf(), chk = Gf(), num = Gf(), den = Gf(), den2 = Gf(), den4 = Gf(), den6 = Gf();
            r[2] = Gf(1); Unpack(r[1], p, 0);
            S(num, r[1]); M(den, num, D); Z(num, num, r[2]); A(den, r[2], den);
            S(den2, den); S(den4, den2); M(den6, den4, den2); M(t, den6, num); M(t, t, den);
            Pow2523(t, t); M(t, t, num); M(t, t, den); M(t, t, den); M(r[0], t, den);
            S(chk, r[0]); M(chk, chk, den);
            if (Neq(chk, num)) M(r[0], r[0], I);
            S(chk, r[0]); M(chk, chk, den);
            if (Neq(chk, num)) return false;
            if (Par(r[0]) == (p[31] >> 7)) Z(r[0], Gf(), r[0]);
            M(r[3], r[0], r[1]);
            return true;
        }
        static bool SBelowL(byte[] s, int off) { for (int i = 31; i >= 0; i--) { if (s[off + i] < L[i]) return true; if (s[off + i] > L[i]) return false; } return false; }
        static byte[] Sha512(params byte[][] parts)
        {
            using (var h = SHA512.Create())
            {
                int n = 0; foreach (var p in parts) n += p.Length;
                var all = new byte[n]; int o = 0; foreach (var p in parts) { Buffer.BlockCopy(p, 0, all, o, p.Length); o += p.Length; }
                return h.ComputeHash(all);
            }
        }
        static byte[] Clamped(byte[] seed) { var d = Sha512(seed); d[0] &= 248; d[31] &= 127; d[31] |= 64; return d; }

        /// <summary>The 32-byte public key for a 32-byte secret seed. Null if the seed isn't 32 bytes.</summary>
        public static byte[] PublicKey(byte[] seed)
        {
            if (seed == null || seed.Length != 32) return null;
            var d = Clamped(seed); var p = Pt(); var pk = new byte[32];
            ScalarBase(p, d, 0); PackPt(pk, 0, p);
            return pk;
        }
        /// <summary>Sign msg with a 32-byte seed: a 64-byte signature. Null if the seed isn't 32 bytes.</summary>
        public static byte[] Sign(byte[] seed, byte[] msg)
        {
            if (seed == null || seed.Length != 32) return null;
            var pk = PublicKey(seed); var d = Clamped(seed);
            var prefix = new byte[32]; Array.Copy(d, 32, prefix, 0, 32);
            var r = Sha512(prefix, msg); Reduce(r);
            var p = Pt(); var sig = new byte[64];
            ScalarBase(p, r, 0); PackPt(sig, 0, p);
            var R = new byte[32]; Array.Copy(sig, R, 32);
            var h = Sha512(R, pk, msg); Reduce(h);
            var x = new long[64];
            for (int i = 0; i < 32; i++) x[i] = r[i];
            for (int i = 0; i < 32; i++) for (int j = 0; j < 32; j++) x[i + j] += (long)h[i] * d[j];
            ModL(sig, 32, x);
            return sig;
        }
        /// <summary>Check a 64-byte signature of msg by a 32-byte public key (rejects non-canonical S).</summary>
        public static bool Verify(byte[] pub, byte[] msg, byte[] sig)
        {
            if (pub == null || sig == null || msg == null || pub.Length != 32 || sig.Length != 64) return false;
            if (!SBelowL(sig, 32)) return false;
            var q = Pt(); var p = Pt();
            if (!UnpackNeg(q, pub)) return false;
            var R = new byte[32]; Array.Copy(sig, R, 32);
            var h = Sha512(R, pub, msg); Reduce(h);
            ScalarMult(p, q, h, 0);
            var b = Pt(); ScalarBase(b, sig, 32);
            Add(p, b);
            var t = new byte[32]; PackPt(t, 0, p);
            int diff = 0; for (int i = 0; i < 32; i++) diff |= t[i] ^ sig[i];
            return diff == 0;
        }
        public static byte[] Sign(byte[] seed, string msg) => Sign(seed, Encoding.UTF8.GetBytes(msg));
        public static bool Verify(byte[] pub, string msg, byte[] sig) => Verify(pub, Encoding.UTF8.GetBytes(msg), sig);
    }

    /// <summary>base64url without padding (keys and signatures in place lists and envelopes).</summary>
    public static class Base64Url
    {
        public static string Encode(byte[] raw) => Convert.ToBase64String(raw).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        /// <summary>Accepts base64url or base64, padded or not. Null on bad input.</summary>
        public static byte[] Decode(string s)
        {
            if (s == null) return null;
            var t = s.Replace('-', '+').Replace('_', '/').TrimEnd('=');
            switch (t.Length % 4) { case 1: return null; case 2: t += "=="; break; case 3: t += "="; break; }
            try { return Convert.FromBase64String(t); } catch (FormatException) { return null; }
        }
    }
}
