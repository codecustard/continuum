// Continuum for C#: hash, roll, license (docs/roll.md, docs/content.md#license). Same rules as packages/world.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace Continuum
{
    /// <summary>One roll's result (continuum.roll/0).</summary>
    public sealed class Outcome
    {
        public string World, Table, Seed;
        public int Entry = -1;
        public bool Nothing;
        public Json Thing;           // the entry's thing, or null
        public string Variant;       // null if none
        public bool HasSize;
        public long Size;
        public string Unit;
        public string Description;
    }

    public static class Rules
    {
        /// <summary>32-bit FNV-1a over the UTF-8 bytes of s.</summary>
        public static uint Fnv1a32(string s)
        {
            uint h = 0x811c9dc5u;
            foreach (byte b in Encoding.UTF8.GetBytes(s ?? "")) { h ^= b; h *= 0x01000193u; }
            return h;
        }
        public static uint Fnv1a32(byte[] bytes)
        {
            uint h = 0x811c9dc5u;
            foreach (byte b in bytes) { h ^= b; h *= 0x01000193u; }
            return h;
        }

        /// <summary>"&lt;game&gt;/world:&lt;id&gt;": the name rolls and links use for a world.</summary>
        public static string WorldRef(Json w) => w["game"].Str() + "/world:" + w["id"].Str();

        public static Outcome RollTable(string world, string tableId, Json table, string seed)
        {
            string key = world + "|" + tableId + "|" + seed;
            uint H(int i) => Fnv1a32(key + "#" + i.ToString(CultureInfo.InvariantCulture));
            var entries = table["entries"].Items;
            if (entries.Count == 0) throw new ArgumentException("table has no entries");
            ulong total = 0;
            foreach (var e in entries) total += (ulong)e["weight"].Num();
            if (total == 0) throw new ArgumentException("table weights sum to 0");
            ulong r = H(0) % total;
            int idx = 0;
            for (; idx < entries.Count; idx++) { ulong w = (ulong)entries[idx]["weight"].Num(); if (r < w) break; r -= w; }
            var en = entries[idx];
            var o = new Outcome { World = world, Table = tableId, Seed = seed, Entry = idx, Nothing = en["nothing"].IsTrue, Description = en["description"].Str() };
            if (en["thing"].IsObject) o.Thing = en["thing"];
            var sz = en["size"];
            if (sz.IsObject)
            {
                long mn = (long)sz["min"].Num(), mx = (long)sz["max"].Num();
                o.HasSize = true; o.Unit = sz["unit"].Str();
                o.Size = mn + (long)(H(1) % (ulong)(mx - mn + 1));
            }
            var vars = en["variants"].Items;
            if (vars.Count > 0) o.Variant = vars[(int)(H(2) % (uint)vars.Count)].Str();
            return o;
        }

        /// <summary>Roll a table in a world record. Throws if the table doesn't exist.</summary>
        public static Outcome Roll(Json world, string tableId, string seed)
        {
            var t = world["body"]["tables"].Get(tableId);
            if (t == null) throw new ArgumentException("no table \"" + tableId + "\" in " + WorldRef(world));
            return RollTable(WorldRef(world), tableId, t, seed);
        }

        static bool LicenseChar(char c, string extra) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || extra.IndexOf(c) >= 0;
        /// <summary>An SPDX id or LicenseRef-&lt;name&gt;.</summary>
        public static bool IsLicense(Json v)
        {
            if (v == null || !v.IsString) return false;
            string s = v.Text;
            const string Ref = "LicenseRef-";
            if (s.StartsWith(Ref, StringComparison.Ordinal))
            {
                int n = s.Length - Ref.Length;
                if (n < 1 || n > 64) return false;
                for (int i = Ref.Length; i < s.Length; i++) if (!LicenseChar(s[i], ".-")) return false;
                return true;
            }
            if (s.Length == 0 || s.Length > 64 || !LicenseChar(s[0], "")) return false;
            foreach (char c in s) if (!LicenseChar(c, ".+-")) return false;
            return true;
        }
        static readonly HashSet<string> Free = new HashSet<string> { "CC0-1.0", "Unlicense", "0BSD" };
        static readonly HashSet<string> Credit = new HashSet<string> { "CC-BY-4.0", "CC-BY-3.0", "CC-BY-2.5", "CC-BY-2.0", "MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "Zlib" };
        static readonly HashSet<string> ShareAlike = new HashSet<string> { "CC-BY-SA-4.0", "CC-BY-SA-3.0", "CC-BY-SA-2.5", "CC-BY-SA-2.0" };
        /// <summary>free | credit | share-alike | ask (no license, unknown or malformed: ask the author).</summary>
        public static string ReuseOf(Json v)
        {
            if (!IsLicense(v)) return "ask";
            if (Free.Contains(v.Text)) return "free";
            if (Credit.Contains(v.Text)) return "credit";
            if (ShareAlike.Contains(v.Text)) return "share-alike";
            return "ask";
        }
    }
}
