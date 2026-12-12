// Continuum for C#: checking records before use (docs/content.md#envelope, docs/world.md). Same rules as
// packages/world/src/validate.ts. Lengths count UTF-16 code units, like JavaScript (and C# strings).
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;

namespace Continuum
{
    public sealed class Issue { public string Path, Message; public override string ToString() => Path + ": " + Message; }
    public sealed class Validation
    {
        public bool Ok = true;
        public List<Issue> Errors = new List<Issue>(), Warnings = new List<Issue>();
    }

    /// <summary>Size caps (conformance section caps).</summary>
    public static class Limits
    {
        public const int Bytes = 512 * 1024, Slug = 64, Id = 128, Author = 128, Ref = 256, HintText = 200, Palette = 16, Assets = 64, AssetName = 128,
            Places = 256, ThingsPerPlace = 256, ExitsPerPlace = 32, Doors = 64, EntriesPerTable = 64, Description = 2000, Name = 120, Components = 32, ComponentBytes = 4096;
        public const int EncounterWaves = 64, CreaturesPerWave = 32; // draft 0007
    }

    internal static class Re
    {
        static readonly Dictionary<string, Regex> Cache = new Dictionary<string, Regex>();
        /// <summary>Whole-string match (JavaScript /^(...)$/ without flags).</summary>
        public static bool Match(string s, string pattern)
        {
            if (s == null) return false;
            Regex r;
            lock (Cache)
                if (!Cache.TryGetValue(pattern, out r)) Cache[pattern] = r = new Regex(@"\A(?:" + pattern + @")\z", RegexOptions.CultureInvariant);
            return r.IsMatch(s);
        }
        public const string Slug = "[a-z0-9][a-z0-9-]{0,63}";
        public const string ExitTo = "([a-z0-9][a-z0-9-]{0,63}:)?[a-z0-9][a-z0-9-]{0,63}";
        public const string TakeoutFrom = "(table|thing):([a-z0-9][a-z0-9-]{0,63})";
        public const string WorldRef = "([a-z0-9][a-z0-9-]{0,63}/world:[a-z0-9][a-z0-9-]{0,127}|walrus:[A-Za-z0-9_-]{43}|sui:0x[0-9a-fA-F]{1,64})";
        public const string Word = "([a-z0-9][a-z0-9-]{0,63}/)?[a-z0-9][a-z0-9-]{0,63}";
        public const string Vocab = @"continuum\.vocab/[0-9]+";
        public const string Hex = "#[0-9a-fA-F]{6}";
        public const string ModelRef = @"(walrus:[A-Za-z0-9_-]{43}|https://[^\s]{1,1024})";
        public const string AssetName = "[A-Za-z0-9._/-]{1,128}";
        public const string AssetRef = @"((walrus:)?[A-Za-z0-9_-]{43}|https://[^\s]{1,1024}|[A-Za-z0-9._/-]{1,128})";
        public const string Date = @"[0-9]{4}-[0-9]{2}-[0-9]{2}[Tt][0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?([Zz]|[+-][0-9]{2}:[0-9]{2})";
    }

    public static class Validator
    {
        enum Word { Core, Extension, UnknownCore, Malformed }
        static readonly HashSet<string> Nouns = new HashSet<string> { "place", "exit", "door", "ground", "water", "path", "structure", "plant", "rock", "item", "creature", "npc", "container", "seat", "light", "sign" };
        static readonly HashSet<string> Verbs = new HashSet<string> { "go", "look", "talk", "say", "give", "take", "drop", "use", "open", "sit", "fish", "fight", "trade", "wave", "enter" };
        public const string CreditLink = @"walrus:[A-Za-z0-9_-]{43}|sui:0x[0-9a-fA-F]{1,64}|https://\S+|[a-z0-9][a-z0-9-]{0,63}/[a-z0-9][a-z0-9-]{0,63}:\S+";
        /// <summary>0011: is this a credit entry's link (walrus:, sui:0x…, game/kind:id or https://)?</summary>
        public static bool CreditLinkOk(string s) => s != null && Re.Match(s, CreditLink);
        /// <summary>0012: the core place nouns and the setting each one names.</summary>
        public static readonly Dictionary<string, string> CorePlaces = new Dictionary<string, string> {
            { "field", "outdoor" }, { "forest", "outdoor" }, { "garden", "outdoor" }, { "street", "outdoor" }, { "square", "outdoor" }, { "shore", "outdoor" }, { "dock", "outdoor" }, { "hill", "outdoor" },
            { "room", "indoor" }, { "hall", "indoor" }, { "shop", "indoor" }, { "stairs", "indoor" }, { "cave", "underground" }, { "tunnel", "underground" }, { "mine", "underground" }, { "cellar", "underground" },
            { "underwater", "water" }, { "pond", "water" }, { "lake", "water" }, { "sea", "water" }, { "sky", "sky" } };
        /// <summary>A place's setting from its `like` (0012), or null if it names none we know.</summary>
        public static string PlaceSetting(Json place) { var l = place?.Get("like"); return l != null && l.IsString && CorePlaces.TryGetValue(l.Text, out var s) ? s : null; }
        static readonly HashSet<string> SharedComponents = new HashSet<string> { "size", "holdable", "owner", "model", "picture" };
        static Word WordKind(Json v, HashSet<string> core)
        {
            if (v == null || !v.IsString || !Re.Match(v.Text, Re.Word)) return Word.Malformed;
            if (v.Text.IndexOf('/') >= 0) return Word.Extension;
            return core.Contains(v.Text) ? Word.Core : Word.UnknownCore;
        }
        static bool Finite(double d) => !double.IsNaN(d) && !double.IsInfinity(d);

        sealed class V
        {
            public Validation R = new Validation();
            public bool NewerVocab, HasAssets;
            public HashSet<string> AssetNames = new HashSet<string>();
            public void Err(string p, string m) { R.Errors.Add(new Issue { Path = p, Message = m }); R.Ok = false; }
            public void Warn(string p, string m) => R.Warnings.Add(new Issue { Path = p, Message = m });
            public string Str(Json o, string key, string path, bool required = false, int max = 0, string pat = null)
            {
                var v = o.Get(key);
                if (v == null) { if (required) Err(path + "." + key, "required"); return null; }
                if (!v.IsString || v.Text.Length == 0) { Err(path + "." + key, "must be a non-empty string"); return null; }
                if (max > 0 && v.Text.Length > max) Err(path + "." + key, "longer than " + max + " characters");
                if (pat != null && !Re.Match(v.Text, pat)) Err(path + "." + key, "doesn't match the allowed pattern");
                return v.Text;
            }
            public void Description(Json o, string path) => Str(o, "description", path, true, Limits.Description);
            public void Pos(Json v, string path)
            {
                if (v == null) return;
                if (!v.IsObject) { Err(path, "must be an object {x, y}"); return; }
                foreach (var k in new[] { "x", "y", "z" })
                {
                    var n = v.Get(k);
                    if (k == "z" && n == null) continue;
                    if (n == null || !n.IsNumber || !Finite(n.Number) || n.Number < 0 || n.Number > 1) Err(path + "." + k, "must be a number from 0 to 1");
                }
            }
            public void Hints(Json v, string path)
            {
                if (v == null) return;
                if (!v.IsObject) { Err(path, "must be an object"); return; }
                var pal = v.Get("palette");
                if (pal != null)
                {
                    if (!pal.IsArray || pal.Items.Count > Limits.Palette) Err(path + ".palette", "must be a list of up to 16 colors");
                    else for (int i = 0; i < pal.Items.Count; i++) { var c = pal.Items[i]; if (!c.IsString || !Re.Match(c.Text, Re.Hex)) Err(path + ".palette[" + i + "]", "must be #rrggbb"); }
                }
                foreach (var k in new[] { "mood", "style" }) if (v.Has(k)) Str(v, k, path, false, Limits.HintText);
                var refs = v.Get("refs");
                if (refs != null) { bool bad = !refs.IsArray; foreach (var x in refs.Items) if (!x.IsString) bad = true; if (bad) Err(path + ".refs", "must be a list of strings"); }
            }
            public Word WordAt(Json v, string path, bool noun)
            {
                var k = WordKind(v, noun ? Nouns : Verbs);
                if (k == Word.Malformed) Err(path, "must be a word: \"core\" or \"namespace/word\" (a-z0-9-)");
                else if (k == Word.UnknownCore) Warn(path, "not a core word in this vocabulary version (treated as unknown, not an error)");
                return k;
            }
            void Model(Json d, string p)
            {
                if (!d.Has("glb") && !d.Has("vox")) { Err(p, "model needs glb or vox (or both)"); return; }
                foreach (var f in new[] { "glb", "vox" })
                {
                    var v = d.Get(f); if (v == null) continue;
                    if (!v.IsString || v.Text.Length == 0 || v.Text.Length > 1024) { Err(p + "." + f, "must be an asset name or a walrus:/https: reference"); continue; }
                    if (!Re.Match(v.Text, Re.ModelRef) && HasAssets && !AssetNames.Contains(v.Text)) Err(p + "." + f, "\"" + v.Text + "\" is not in the record's assets");
                }
                if (d.Has("vox")) { var c = d.Get("cell_m"); if (!(c != null && c.IsNumber && c.Number > 0 && c.Number <= 10)) Err(p + ".cell_m", "required with vox: the size of one voxel in metres (0 < cell_m <= 10)"); }
                var up = d.Get("up");
                if (up != null && (!up.IsString || (up.Text != "y" && up.Text != "z"))) Err(p + ".up", "must be \"y\" or \"z\"");
            }
            // picture (draft 0009, not accepted): a draft is never an error. Problems are warnings; readers ignore that picture.
            void Picture(Json d, string p)
            {
                var v = d.Get("image");
                if (v == null || !v.IsString || v.Text.Length == 0 || v.Text.Length > 1024) Warn(p + ".image", "picture (draft 0009) ignored: image must be an asset name or a walrus:/https: reference");
                else if (!Re.Match(v.Text, Re.ModelRef) && HasAssets && !AssetNames.Contains(v.Text)) Warn(p + ".image", "picture (draft 0009) ignored: \"" + v.Text + "\" is not in the record's assets");
                var a = d.Get("alt");
                if (a == null || !a.IsString || a.Text.Trim().Length == 0 || a.Text.Length > 240) Warn(p + ".alt", "picture (draft 0009) ignored: alt must say what the picture shows (1 to 240 characters)");
            }
            // origin.credit (0011): who or what to credit, shown, never proof.
            public void Credit(Json v)
            {
                if (!v.IsArray) { Err("$.origin.credit", "must be a list of {name, role?, link?, game?}"); return; }
                if (v.Items.Count > 16) Err("$.origin.credit", "more than 16 entries");
                for (int i = 0; i < v.Items.Count; i++)
                {
                    var e = v.Items[i]; string p = "$.origin.credit[" + i + "]";
                    if (!e.IsObject) { Err(p, "must be an object {name, role?, link?, game?}"); continue; }
                    Str(e, "name", p, true, 120);
                    Str(e, "role", p, false, 40);
                    var link = Str(e, "link", p, false, 256);
                    if (link != null && !Re.Match(link, CreditLink)) Err(p + ".link", "must be a record reference (walrus:, sui:, game/kind:id) or an https:// link");
                    Str(e, "game", p, false, 0, Re.Slug);
                }
            }
            public void Components(Json v, string path)
            {
                if (v == null) return;
                if (!v.IsObject) { Err(path, "must be an object of component name -> data"); return; }
                if (v.Fields.Count > Limits.Components) Err(path, "more than " + Limits.Components + " components");
                foreach (var kv in v.Fields)
                {
                    string p = path + "[\"" + kv.Key + "\"]";
                    var k = WordKind(new Json(kv.Key), SharedComponents);
                    if (k == Word.Malformed) { Err(p, "component name must be \"shared\" or \"namespace/name\" (a-z0-9-)"); continue; }
                    if (k == Word.UnknownCore) { if (NewerVocab) Warn(p, "not a shared component in continuum.vocab/0"); else Err(p, "not a shared component; a game's own components must be namespaced"); continue; }
                    var d = kv.Value;
                    if (!d.IsObject) { Err(p, "must be an object (plain data)"); continue; }
                    int bytes = System.Text.Encoding.UTF8.GetByteCount(d.Stringify());
                    if (bytes > Limits.ComponentBytes) Err(p, "component data is " + bytes + " bytes, cap is " + Limits.ComponentBytes);
                    if (k != Word.Core) continue;
                    if (kv.Key == "size") { var val = d.Get("value"); var u = d.Get("unit"); if (val == null || !val.IsNumber || !Finite(val.Number) || u == null || !u.IsString || u.Text.Length == 0) Err(p, "size must be {value: number, unit: string}"); }
                    if (kv.Key == "owner") { var h = d.Get("handle"); if (h == null || !h.IsString || h.Text.Length == 0 || h.Text.Length > 128) Err(p, "owner must be {handle: string}"); }
                    if (kv.Key == "model") Model(d, p);
                    if (kv.Key == "picture") Picture(d, p);
                }
            }
            public void IsLike(Json t, string path)
            {
                var isK = Word.Malformed;
                if (!t.Has("is")) Err(path + ".is", "required"); else isK = WordAt(t.Get("is"), path + ".is", true);
                var like = t.Get("like");
                if (like != null)
                {
                    var lk = WordAt(like, path + ".like", true);
                    if (lk == Word.Extension || (lk == Word.UnknownCore && !NewerVocab)) Err(path + ".like", "must be a core noun (it is the fallback for engines that don't know \"is\")");
                }
                else if (isK == Word.Extension || isK == Word.UnknownCore) Err(path + ".like", "required when \"is\" is not a core noun");
            }
            public void ThingBase(Json t, string path)
            {
                if (!t.IsObject) { Err(path, "must be an object"); return; }
                IsLike(t, path);
                Str(t, "name", path, false, Limits.Name);
                Description(t, path);
                var vb = t.Get("verbs");
                if (vb != null)
                {
                    if (!vb.IsArray) Err(path + ".verbs", "must be a list");
                    else for (int i = 0; i < vb.Items.Count; i++) WordAt(vb.Items[i], path + ".verbs[" + i + "]", false);
                }
                Hints(t.Get("hints"), path + ".hints");
                Components(t.Get("components"), path + ".components");
            }
            public void Envelope(Json r, string kind)
            {
                if (r["schema"].Str() != "continuum.content/0") Err("$.schema", "must be \"continuum.content/0\"");
                Str(r, "game", "$", true, 0, Re.Slug);
                if (r["kind"].Str("\u0001") != kind) Err("$.kind", "must be \"" + kind + "\"");
                Str(r, "id", "$", true, Limits.Id);
                Str(r, "name", "$", true, Limits.Name);
                var pub = Str(r, "published", "$", true);
                var lic = r.Get("license");
                if (lic != null && !Rules.IsLicense(lic)) Err("$.license", "must be an SPDX license id or LicenseRef-<name>");
                if (pub != null && !Re.Match(pub, Re.Date)) Err("$.published", "must be an RFC 3339 date-time");
                var o = r.Get("origin");
                if (o == null || !o.IsObject) Err("$.origin", "required object {author, parent, game}");
                else
                {
                    Str(o, "author", "$.origin", true, Limits.Author);
                    var par = o.Get("parent");
                    if (par == null) Err("$.origin.parent", "required (string or null)");
                    else if (!par.IsNull && !par.IsString) Err("$.origin.parent", "must be a string or null");
                    else if (par.IsString && (par.Text.Length == 0 || par.Text.Length > Limits.Ref)) Err("$.origin.parent", "must be a reference of 1 to 256 characters");
                    Str(o, "game", "$.origin", true, 0, Re.Slug);
                    var sup = o.Get("supersedes");
                    if (sup != null)
                    {
                        if (!sup.IsString || sup.Text.Length == 0) Err("$.origin.supersedes", "must be a reference string (the version this one replaces)");
                        else if (sup.Text.Length > Limits.Ref) Err("$.origin.supersedes", "too long (max 256)");
                    }
                    var cr = o.Get("credit");
                    if (cr != null) Credit(cr);
                }
                var a = r.Get("assets");
                if (a != null)
                {
                    bool bad = !a.IsObject; foreach (var kv in a.Fields) if (!kv.Value.IsString) bad = true;
                    if (bad) Err("$.assets", "must be an object of file name -> blob id or URL");
                    else
                    {
                        HasAssets = true;
                        if (a.Fields.Count > Limits.Assets) Err("$.assets", "more than 64 files");
                        foreach (var kv in a.Fields)
                        {
                            AssetNames.Add(kv.Key);
                            if (!Re.Match(kv.Key, Re.AssetName) || kv.Key.Contains("..")) Err("$.assets[\"" + (kv.Key.Length > 40 ? kv.Key.Substring(0, 40) : kv.Key) + "\"]", "file name must be 1 to 128 characters of A-Za-z0-9._/- (no \"..\")");
                            else if (!Re.Match(kv.Value.Text, Re.AssetRef) || kv.Value.Text.Contains("..")) Err("$.assets[\"" + kv.Key + "\"]", "must be a Walrus blob id or an https:// URL");
                        }
                    }
                }
            }
            public void Vocab(Json b)
            {
                var v = b.Get("vocab");
                if (v == null || !v.IsString || !Re.Match(v.Text, Re.Vocab)) Err("$.body.vocab", "must be like \"continuum.vocab/0\"");
                else if (v.Text != "continuum.vocab/0") { NewerVocab = true; Warn("$.body.vocab", "written against a newer vocabulary; newer words are unknown words"); }
            }
            public void Rating(Json b) { var r = b["rating"].Str(); if (r != "everyone" && r != "teen" && r != "mature") Err("$.body.rating", "must be everyone, teen or mature"); }
        }

        /// <summary>Check only the envelope of any record (any kind).</summary>
        public static Validation Envelope(Json r)
        {
            var c = new V();
            if (r == null || !r.IsObject) { c.Err("$", "must be an object"); return c.R; }
            var k = r.Get("kind");
            if (k == null || !k.IsString || !Re.Match(k.Text, Re.Slug)) c.Err("$.kind", "required: a-z0-9-");
            c.Envelope(r, r["kind"].Str("\u0001"));
            if (!r.Has("body")) c.Err("$.body", "required");
            return c.R;
        }

        /// <summary>A record of kind "thing". docs/content.md#thing</summary>
        public static Validation Thing(Json r)
        {
            var c = new V();
            if (r == null || !r.IsObject) { c.Err("$", "must be an object"); return c.R; }
            c.Envelope(r, "thing");
            var b = r["body"];
            if (!b.IsObject) { c.Err("$.body", "required object"); return c.R; }
            c.Vocab(b); c.Rating(b);
            var t = b.Get("thing");
            if (t == null || !t.IsObject) c.Err("$.body.thing", "required object (a thing, as in a world)");
            else
            {
                c.ThingBase(t, "$.body.thing");
                foreach (var k in new[] { "at", "table", "count" }) if (t.Has(k)) c.Err("$.body.thing." + k, "not allowed on a thing record (it has no place)");
            }
            return c.R;
        }

        /// <summary>A record of kind "encounter" (draft 0007): waves of creatures in order.</summary>
        public static Validation Encounter(Json r)
        {
            var c = new V();
            if (r == null || !r.IsObject) { c.Err("$", "must be an object"); return c.R; }
            c.Envelope(r, "encounter");
            var b = r["body"];
            if (!b.IsObject) { c.Err("$.body", "required object"); return c.R; }
            c.Vocab(b); c.Rating(b);
            c.Description(b, "$.body");
            c.Components(b.Get("components"), "$.body.components");
            var waves = b.Get("waves");
            if (waves == null || !waves.IsArray || waves.Items.Count == 0) { c.Err("$.body.waves", "required: a list of at least one wave, in order"); return c.R; }
            if (waves.Items.Count > Limits.EncounterWaves) c.Err("$.body.waves", "more than " + Limits.EncounterWaves + " waves");
            for (int i = 0; i < waves.Items.Count; i++)
            {
                var w = waves.Items[i]; string p = "$.body.waves[" + i + "]";
                if (!w.IsObject) { c.Err(p, "must be an object"); continue; }
                c.Str(w, "name", p, false, Limits.Name);
                c.Str(w, "description", p, false, Limits.Description);
                var cr = w.Get("creatures");
                if (cr == null || !cr.IsArray || cr.Items.Count == 0) { c.Err(p + ".creatures", "required: a list of at least one creature"); continue; }
                if (cr.Items.Count > Limits.CreaturesPerWave) c.Err(p + ".creatures", "more than " + Limits.CreaturesPerWave + " creatures");
                for (int j = 0; j < cr.Items.Count; j++)
                {
                    var t = cr.Items[j]; string q = p + ".creatures[" + j + "]";
                    if (!t.IsObject) { c.Err(q, "must be an object"); continue; }
                    c.IsLike(t, q);
                    c.Str(t, "name", q, false, Limits.Name);
                    var n = t.Get("count"); if (n != null && (!n.IsInteger || n.Number < 1 || n.Number > 1000)) c.Err(q + ".count", "must be an integer from 1 to 1000");
                    var bo = t.Get("boss"); if (bo != null && !bo.IsBool) c.Err(q + ".boss", "must be true or false");
                    c.Components(t.Get("components"), q + ".components");
                }
            }
            return c.R;
        }

        /// <summary>A world record. docs/world.md#reading-a-world-record-safely</summary>
        public static Validation World(Json r)
        {
            var c = new V();
            if (r == null || !r.IsObject) { c.Err("$", "must be an object"); return c.R; }
            c.Envelope(r, "world");
            var b = r["body"];
            if (!b.IsObject) { c.Err("$.body", "required object"); return c.R; }
            if (b["world"].Str() != "continuum.world/0") c.Err("$.body.world", "must be \"continuum.world/0\"");
            c.Vocab(b);
            c.Description(b, "$.body");
            c.Rating(b);
            c.Hints(b.Get("hints"), "$.body.hints");
            var placeIds = new HashSet<string>(); var thingIds = new HashSet<string>(); var chunkIds = new HashSet<string>(); var tableIds = new HashSet<string>();
            var usedTables = new List<KeyValuePair<string, string>>();
            var ch = b.Get("chunks");
            if (ch != null)
            {
                if (!ch.IsArray) c.Err("$.body.chunks", "must be a list");
                else for (int i = 0; i < ch.Items.Count; i++)
                    {
                        var x = ch.Items[i]; string p = "$.body.chunks[" + i + "]";
                        if (!x.IsObject) { c.Err(p, "must be an object"); continue; }
                        var id = c.Str(x, "id", p, true, 0, Re.Slug);
                        if (id != null) { if (chunkIds.Contains(id)) c.Err(p + ".id", "duplicate chunk id"); chunkIds.Add(id); }
                        c.Str(x, "ref", p, true, Limits.Ref);
                        c.Description(x, p);
                    }
            }
            var pls = b.Get("places");
            if (pls == null || !pls.IsArray || pls.Items.Count == 0) c.Err("$.body.places", "must be a non-empty list");
            else
            {
                var places = pls.Items;
                if (places.Count > Limits.Places) c.Err("$.body.places", "more than 256 places");
                for (int i = 0; i < places.Count; i++)
                {
                    var pl = places[i]; string p = "$.body.places[" + i + "]";
                    if (!pl.IsObject) { c.Err(p, "must be an object"); continue; }
                    var id = c.Str(pl, "id", p, true, 0, Re.Slug);
                    if (id != null) { if (placeIds.Contains(id)) c.Err(p + ".id", "duplicate place id"); placeIds.Add(id); }
                    c.Str(pl, "name", p, true, Limits.Name);
                    c.Description(pl, p);
                    var sz = pl["size"].Str(); if (sz != "small" && sz != "medium" && sz != "large") c.Err(p + ".size", "must be small, medium or large");
                    // 0012: what kind of place; the same rule as a thing's like (unknown = error, unless a newer vocabulary)
                    var lk = pl.Get("like");
                    if (lk != null)
                    {
                        if (!lk.IsString || !Re.Match(lk.Text, Re.Slug)) c.Err(p + ".like", "must be a core place noun (a bare word like tunnel, room, field)");
                        else if (!CorePlaces.ContainsKey(lk.Text)) { if (c.NewerVocab) c.Warn(p + ".like", "not a core place noun in this vocabulary version (ignored)"); else c.Err(p + ".like", "not a core place noun"); }
                    }
                    c.Hints(pl.Get("hints"), p + ".hints");
                    var th = pl.Get("things");
                    if (th == null) continue;
                    if (!th.IsArray) { c.Err(p + ".things", "must be a list"); continue; }
                    if (th.Items.Count > Limits.ThingsPerPlace) c.Err(p + ".things", "more than 256 things");
                    for (int j = 0; j < th.Items.Count; j++)
                    {
                        var t = th.Items[j]; string tp = p + ".things[" + j + "]";
                        c.ThingBase(t, tp);
                        if (!t.IsObject) continue;
                        var tid = c.Str(t, "id", tp, true, 0, Re.Slug);
                        if (tid != null) { if (thingIds.Contains(tid)) c.Err(tp + ".id", "duplicate thing id"); thingIds.Add(tid); }
                        c.Pos(t.Get("at"), tp + ".at");
                        var n = t.Get("count"); if (n != null && (!n.IsInteger || n.Number < 1 || n.Number > 1000)) c.Err(tp + ".count", "must be an integer from 1 to 1000");
                        if (t.Has("table")) { var tb = c.Str(t, "table", tp, false, 0, Re.Slug); if (tb != null) usedTables.Add(new KeyValuePair<string, string>(tb, tp + ".table")); }
                    }
                }
                var dirs = new HashSet<string> { "n", "e", "s", "w", "up", "down", "in", "out" };
                for (int i = 0; i < places.Count; i++)
                {
                    var pl = places[i]; var ex = pl.Get("exits");
                    if (!pl.IsObject || ex == null) continue;
                    string p = "$.body.places[" + i + "].exits";
                    if (!ex.IsArray) { c.Err(p, "must be a list"); continue; }
                    if (ex.Items.Count > Limits.ExitsPerPlace) c.Err(p, "more than 32 exits");
                    for (int j = 0; j < ex.Items.Count; j++)
                    {
                        var e = ex.Items[j]; string ep = p + "[" + j + "]";
                        if (!e.IsObject) { c.Err(ep, "must be an object"); continue; }
                        var to = c.Str(e, "to", ep, true, 0, Re.ExitTo);
                        if (to != null)
                        {
                            int colon = to.IndexOf(':');
                            if (colon >= 0) { if (!chunkIds.Contains(to.Substring(0, colon))) c.Err(ep + ".to", "chunk is not declared in body.chunks"); }
                            else if (!placeIds.Contains(to)) c.Err(ep + ".to", "no place \"" + to + "\"");
                        }
                        var d = e.Get("dir"); if (d != null && (!d.IsString || !dirs.Contains(d.Text))) c.Err(ep + ".dir", "must be n, e, s, w, up, down, in or out");
                        c.Description(e, ep);
                    }
                }
            }
            var drs = b.Get("doors");
            if (drs == null || !drs.IsArray || drs.Items.Count == 0) c.Err("$.body.doors", "must be a non-empty list (visitors need a way in)");
            else
            {
                if (drs.Items.Count > Limits.Doors) c.Err("$.body.doors", "more than 64 doors");
                var doorIds = new HashSet<string>();
                for (int i = 0; i < drs.Items.Count; i++)
                {
                    var d = drs.Items[i]; string p = "$.body.doors[" + i + "]";
                    if (!d.IsObject) { c.Err(p, "must be an object"); continue; }
                    var id = c.Str(d, "id", p, true, 0, Re.Slug);
                    if (id != null) { if (doorIds.Contains(id)) c.Err(p + ".id", "duplicate door id"); doorIds.Add(id); }
                    var pl = c.Str(d, "place", p, true, 0, Re.Slug);
                    if (pl != null && !placeIds.Contains(pl)) c.Err(p + ".place", "no place \"" + pl + "\" (a door must be in the main record)");
                    c.Pos(d.Get("at"), p + ".at");
                    c.Description(d, p);
                    var l = d.Get("link");
                    if (l != null)
                    {
                        if (!l.IsObject) c.Err(p + ".link", "must be an object {world, door}");
                        else
                        {
                            c.Str(l, "world", p + ".link", true, 0, Re.WorldRef);
                            c.Str(l, "door", p + ".link", true, 0, Re.Slug);
                            if (l.Has("description")) c.Str(l, "description", p + ".link", false, Limits.Description);
                        }
                    }
                }
            }
            var st = b.Get("start");
            if (st != null && (!st.IsString || !placeIds.Contains(st.Text))) c.Err("$.body.start", "no such place");
            var tbs = b.Get("tables");
            if (tbs != null)
            {
                if (!tbs.IsObject) c.Err("$.body.tables", "must be an object of tables by id");
                else foreach (var kv in tbs.Fields)
                    {
                        string p = "$.body.tables." + kv.Key; var t = kv.Value;
                        if (!Re.Match(kv.Key, Re.Slug)) c.Err(p, "table id must be a-z0-9-");
                        tableIds.Add(kv.Key);
                        if (!t.IsObject) { c.Err(p, "must be an object"); continue; }
                        if (t["roll"].Str() != "continuum.roll/0") c.Err(p + ".roll", "must be \"continuum.roll/0\"");
                        var vb = t.Get("verb"); if (vb != null) c.WordAt(vb, p + ".verb", false);
                        var en = t.Get("entries");
                        if (en == null || !en.IsArray || en.Items.Count == 0) { c.Err(p + ".entries", "must be a non-empty list"); continue; }
                        if (en.Items.Count > Limits.EntriesPerTable) c.Err(p + ".entries", "more than 64 entries");
                        for (int i = 0; i < en.Items.Count; i++)
                        {
                            var e = en.Items[i]; string ep = p + ".entries[" + i + "]";
                            if (!e.IsObject) { c.Err(ep, "must be an object"); continue; }
                            var w = e.Get("weight"); if (w == null || !w.IsInteger || w.Number < 1 || w.Number > 1000000) c.Err(ep + ".weight", "must be an integer from 1 to 1000000");
                            bool hasThing = e.Has("thing");
                            var no = e.Get("nothing"); bool nothing = no != null && no.IsTrue;
                            if (nothing && hasThing) c.Err(ep, "has both \"nothing\" and \"thing\"");
                            else if (!nothing && !hasThing) c.Err(ep, "needs \"nothing\": true or a \"thing\"");
                            if (no != null && !nothing) c.Err(ep + ".nothing", "must be true if present");
                            if (hasThing) c.ThingBase(e["thing"], ep + ".thing");
                            if (e.Has("description")) c.Str(e, "description", ep, false, Limits.Description);
                            var sz = e.Get("size");
                            if (sz != null)
                            {
                                if (!sz.IsObject || !sz["min"].IsInteger || !sz["max"].IsInteger || !sz["unit"].IsString) c.Err(ep + ".size", "must be {min, max, unit} with integer min and max");
                                else if (sz["min"].Number > sz["max"].Number) c.Err(ep + ".size", "min is greater than max");
                            }
                            var vs = e.Get("variants");
                            if (vs != null) { bool bad = !vs.IsArray || vs.Items.Count == 0; foreach (var x in vs.Items) if (!x.IsString || x.Text.Length == 0) bad = true; if (bad) c.Err(ep + ".variants", "must be a non-empty list of names"); }
                        }
                    }
            }
            foreach (var u in usedTables) if (!tableIds.Contains(u.Key)) c.Err(u.Value, "no table \"" + u.Key + "\"");
            var tko = b.Get("takeout");
            if (tko != null)
            {
                if (!tko.IsArray) c.Err("$.body.takeout", "must be a list");
                else for (int i = 0; i < tko.Items.Count; i++)
                    {
                        var t = tko.Items[i]; string p = "$.body.takeout[" + i + "]";
                        if (!t.IsObject) { c.Err(p, "must be an object"); continue; }
                        var from = c.Str(t, "from", p, true);
                        if (from != null)
                        {
                            var m = Regex.Match(from, @"\A(?:" + Re.TakeoutFrom + @")\z", RegexOptions.CultureInvariant);
                            if (!m.Success) c.Err(p + ".from", "must be \"table:<id>\" or \"thing:<id>\"");
                            else if (m.Groups[1].Value == "table" && !tableIds.Contains(m.Groups[2].Value)) c.Err(p + ".from", "no such table");
                            else if (m.Groups[1].Value == "thing" && !thingIds.Contains(m.Groups[2].Value)) c.Err(p + ".from", "no such thing");
                        }
                        c.Description(t, p);
                    }
            }
            return c.R;
        }

        /// <summary>Parse + validate untrusted text, with the size cap before parsing.</summary>
        public static Validation ParseWorld(string text, out Json world, int maxBytes = Limits.Bytes)
        {
            world = null;
            var v = new Validation();
            int bytes = System.Text.Encoding.UTF8.GetByteCount(text ?? "");
            if (bytes > maxBytes) { v.Ok = false; v.Errors.Add(new Issue { Path = "$", Message = "record is " + bytes + " bytes, cap is " + maxBytes }); return v; }
            try { world = Json.Parse(text); } catch (FormatException e) { v.Ok = false; v.Errors.Add(new Issue { Path = "$", Message = "not JSON: " + e.Message }); return v; }
            return World(world);
        }

        /// <summary>A chunk record against its main world record. docs/world.md#big-worlds-chunks</summary>
        public static Validation Chunk(Json r, Json main)
        {
            var c = new V();
            if (r == null || !r.IsObject) { c.Err("$", "must be an object"); return c.R; }
            if (r["schema"].Str() != "continuum.content/0") c.Err("$.schema", "must be \"continuum.content/0\"");
            if (r["kind"].Str() != "world") c.Err("$.kind", "must be \"world\"");
            if (r["game"].Str("\u0001") != main["game"].Str()) c.Err("$.game", "must be the world's game");
            var b = r["body"];
            if (!b.IsObject) { c.Err("$.body", "required object"); return c.R; }
            if (b["world"].Str() != "continuum.world/0") c.Err("$.body.world", "must be \"continuum.world/0\"");
            var chunkId = c.Str(b, "chunk", "$.body", true, 0, Re.Slug);
            Json decl = null;
            var chunkIds = new HashSet<string>();
            foreach (var x in main["body"]["chunks"].Items) { chunkIds.Add(x["id"].Str()); if (chunkId != null && x["id"].Str() == chunkId) decl = x; }
            if (chunkId != null && decl == null) c.Err("$.body.chunk", "the world declares no such chunk");
            if (chunkId != null && r["id"].Str("\u0001") != main["id"].Str() + "#" + chunkId) c.Err("$.id", "must be \"<world id>#<chunk>\"");
            foreach (var k in new[] { "doors", "tables", "takeout", "chunks" }) if (b.Has(k)) c.Err("$.body." + k, "not allowed in a chunk (keep it in the main record)");
            var mainPlaces = new HashSet<string>(); var mainThings = new HashSet<string>(); var tables = new HashSet<string>(); var mine = new HashSet<string>();
            foreach (var p in main["body"]["places"].Items) { mainPlaces.Add(p["id"].Str()); foreach (var t in p["things"].Items) mainThings.Add(t["id"].Str()); }
            foreach (var kv in main["body"]["tables"].Fields) tables.Add(kv.Key);
            var pls = b.Get("places");
            if (pls == null || !pls.IsArray || pls.Items.Count == 0) { c.Err("$.body.places", "must be a non-empty list"); return c.R; }
            var places = pls.Items;
            for (int i = 0; i < places.Count; i++)
            {
                var pl = places[i]; string p = "$.body.places[" + i + "]";
                if (!pl.IsObject) { c.Err(p, "must be an object"); continue; }
                var id = c.Str(pl, "id", p, true, 0, Re.Slug);
                if (id != null)
                {
                    if (mainPlaces.Contains(id) || mine.Contains(id)) c.Err(p + ".id", "place id is already used in this world");
                    if (decl != null && decl.Has("places") && !decl["places"].Items.Any(x => x.Str() == id)) c.Warn(p + ".id", "not in the main record's list for this chunk");
                    mine.Add(id);
                }
                c.Str(pl, "name", p, true, Limits.Name);
                c.Description(pl, p);
                var sz = pl["size"].Str(); if (sz != "small" && sz != "medium" && sz != "large") c.Err(p + ".size", "must be small, medium or large");
                var things = pl["things"].Items;
                for (int j = 0; j < things.Count; j++)
                {
                    var t = things[j]; string tp = p + ".things[" + j + "]";
                    c.ThingBase(t, tp);
                    if (!t.IsObject) continue;
                    var tid = c.Str(t, "id", tp, true, 0, Re.Slug);
                    if (tid != null && mainThings.Contains(tid)) c.Err(tp + ".id", "thing id is already used in this world");
                    c.Pos(t.Get("at"), tp + ".at");
                    var tb = t.Get("table"); if (tb != null && (!tb.IsString || !tables.Contains(tb.Text))) c.Err(tp + ".table", "no such table in the main record");
                }
            }
            for (int i = 0; i < places.Count; i++)
            {
                var exits = places[i]["exits"].Items;
                for (int j = 0; j < exits.Count; j++)
                {
                    var e = exits[j]; string ep = "$.body.places[" + i + "].exits[" + j + "]";
                    var to = c.Str(e, "to", ep, true, 0, Re.ExitTo);
                    if (to == null) continue;
                    int colon = to.IndexOf(':');
                    if (colon >= 0)
                    {
                        string chn = to.Substring(0, colon), pid = to.Substring(colon + 1);
                        if (chunkId != null && chn == chunkId ? !mine.Contains(pid) : !chunkIds.Contains(chn)) c.Err(ep + ".to", "can't resolve");
                    }
                    else if (!mainPlaces.Contains(to) && !mine.Contains(to)) c.Err(ep + ".to", "no such place in the main record or this chunk");
                    c.Description(e, ep);
                }
            }
            return c.R;
        }

        /// <summary>One creature of an encounter wave, as a game spawns it.</summary>
        public sealed class Spawn { public string Is, Like, Name; public long Count = 1; public bool Boss; }
        /// <summary>The waves of a valid encounter record, in order (check it with Encounter first).</summary>
        public static List<List<Spawn>> EncounterWaves(Json r)
        {
            var outp = new List<List<Spawn>>();
            foreach (var w in r["body"]["waves"].Items)
            {
                var wave = new List<Spawn>();
                foreach (var t in w["creatures"].Items)
                    wave.Add(new Spawn { Is = t["is"].Str(), Like = t["like"].Str(t["is"].Str()), Name = t["name"].Str(), Count = (long)t["count"].Num(1), Boss = t["boss"].IsTrue });
                outp.Add(wave);
            }
            return outp;
        }
    }
}
