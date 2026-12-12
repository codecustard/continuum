// What a place or thing says it is, read the same way as packages/world meaning() and the Godot/C++ libraries
// (conformance section `meaning`). Use it before you draw: a tunnel gets rock, a room gets walls.
//   var m = Meaning.Of(place);              // or Meaning.Of(thing), Meaning.Of(place, world)
//   if (m.Setting == "underground") ...     // underground indoor outdoor water sky unknown
// Rules: docs/world.md#what-a-place-or-thing-is. Word lists: MeaningData.cs (generated). Presentation only.
using System;
using System.Collections.Generic;
using System.Linq;

namespace Continuum
{
    public sealed class Meaning
    {
        public string Setting = "unknown";
        /// <summary>true lit, false dark, null can't tell.</summary>
        public bool? Lit;
        public bool Night;
        /// <summary>Sorted (ordinal).</summary>
        public List<string> Props = new List<string>();
        public string Like;       // null: none
        public string SizeClass;  // null: none
        /// <summary>Behavior words (behaviors.json) its words suggest, sorted (ordinal).</summary>
        public List<string> Suggests = new List<string>();

        static Json data;
        static Dictionary<string, string> settingOf, adjOf, sizeOf, nounSize;
        static Json D
        {
            get
            {
                if (data != null) return data;
                var d = Json.Parse(MeaningData.Json);
                settingOf = Index(d["settings"]); adjOf = Index(d["adjectives"]); sizeOf = Index(d["sizes"]); nounSize = d.Has("size_by_noun") ? Index(d["size_by_noun"]) : new Dictionary<string, string>();
                return data = d;
            }
        }
        static Dictionary<string, string> Index(Json lists)
        {
            var m = new Dictionary<string, string>(StringComparer.Ordinal);
            foreach (var kv in lists.Fields) foreach (var w in kv.Value.Items) if (!m.ContainsKey(w.Str())) m[w.Str()] = kv.Key;
            return m;
        }
        static bool In(string list, string w) => D[list].Items.Any(x => x.Str() == w);
        static string Find(Dictionary<string, string> m, string w) => w != null && m.TryGetValue(w, out var s) ? s : null;
        static int Encl(string s) => s == null ? 0 : (int)D["enclosure"][s].Num(0);

        /// <summary>Lowercase ASCII; anything but a-z and 0-9 separates words. At most cap words.</summary>
        public static List<string> Words(Json text, int cap)
        {
            var output = new List<string>();
            if (text == null || !text.IsString) return output;
            var cur = new System.Text.StringBuilder();
            foreach (char ch in text.Str())
            {
                if (output.Count >= cap) break;
                int c = ch;
                if (c >= 65 && c <= 90) c += 32;
                if ((c >= 97 && c <= 122) || (c >= 48 && c <= 57)) cur.Append((char)c);
                else if (cur.Length > 0) { output.Add(cur.ToString()); cur.Clear(); }
            }
            if (cur.Length > 0 && output.Count < cap) output.Add(cur.ToString());
            return output;
        }

        static string Container(List<string> ws)
        {
            for (int i = 0; i < ws.Count; i++)
            {
                if (!In("containers", ws[i])) continue;
                int j = i + 1;
                if (j < ws.Count && In("articles", ws[j])) j++;
                string target = j < ws.Count ? Find(settingOf, ws[j]) : null;
                if (target == null && j + 1 < ws.Count) target = Find(settingOf, ws[j + 1]);
                if (target != null && Encl(target) > 0) return target;
            }
            return null;
        }

        static string SizeFromComponent(Json c)
        {
            if (c == null || !c.IsObject) return null;
            var v = c["value"]; var u = c["unit"];
            if (!v.IsNumber || double.IsNaN(v.Num()) || double.IsInfinity(v.Num()) || v.Num() < 0 || !u.IsString) return null;
            double per = u.Str() == "mm" ? 0.001 : u.Str() == "cm" ? 0.01 : u.Str() == "m" ? 1 : u.Str() == "km" ? 1000 : -1;
            if (per < 0) return null;
            double m = v.Num() * per;
            return m < 0.1 ? "tiny" : m < 0.5 ? "small" : m < 2 ? "medium" : m < 10 ? "large" : "huge";
        }

        /// <summary>A place, or a thing (anything with a string `is`). world (a world record) only adds night words from its name.</summary>
        public static Meaning Of(Json item, Json world = null)
        {
            var d = D; var caps = d["caps"];
            item = item ?? Json.NullValue;
            var o = new Meaning();
            bool thing = item["is"].IsString;
            var N = Words(item["name"], (int)caps["name_words"].Num());
            var Dw = Words(item["description"], (int)caps["description_words"].Num());
            var extra = new List<string>();
            if (!thing)
            {
                var ts = item["things"].Items;
                for (int k = 0; k < ts.Count && k < (int)caps["things"].Num(); k++)
                {
                    if (!ts[k].IsObject) continue;
                    extra.AddRange(Words(ts[k]["name"], (int)caps["thing_words"].Num()));
                    extra.AddRange(Words(ts[k]["description"], (int)caps["thing_words"].Num()));
                }
            }
            var l = item["like"];
            if (!thing) { if (l.IsString && d["places"].Has(l.Str())) o.Like = l.Str(); }
            else if (l.IsString && In("nouns", l.Str())) o.Like = l.Str();
            else if (In("nouns", item["is"].Str())) o.Like = item["is"].Str();

            var nd = N.Concat(Dw).ToList();
            var adj = nd.Select(w => Find(adjOf, w)).FirstOrDefault(s => s != null);
            if (!thing && o.Like != null) o.Setting = d["places"][o.Like].Str();
            else if (adj != null) o.Setting = adj;
            else
            {
                string head = null;
                foreach (var w in N) { var s = Find(settingOf, w); if (s != null) head = s; }
                var box = Container(N) ?? Container(Dw);
                if (head != null) o.Setting = box != null && Encl(box) > Encl(head) ? box : head;
                else if (box != null) o.Setting = box;
                else
                {
                    var count = new Dictionary<string, int>();
                    foreach (var w in Dw)
                    {
                        var s = Find(settingOf, w);
                        if (s == "sky") s = "outdoor";
                        if (s != null) count[s] = (count.TryGetValue(s, out var n) ? n : 0) + 1;
                    }
                    int best = count.Count == 0 ? 0 : count.Values.Max();
                    if (best > 0) foreach (var s in d["tie_order"].Items) if (count.TryGetValue(s.Str(), out var n) && n == best) { o.Setting = s.Str(); break; }
                }
            }

            var all = new HashSet<string>(nd.Concat(extra), StringComparer.Ordinal);
            if (o.Like != null) all.Add(o.Like);
            bool Any(IEnumerable<string> ws, string list) => ws.Any(w => In(list, w));
            o.Props = d["props"].Fields.Select(kv => kv.Key).OrderBy(k => k, StringComparer.Ordinal)
                .Where(p => d["props"][p].Items.Any(w => all.Contains(w.Str()))).ToList();
            o.Night = Any(all, "night") || (world != null && Any(Words(world["name"], (int)caps["name_words"].Num()), "night"));
            if (Any(all, "light")) o.Lit = true;
            else if (Any(all, "dark") || o.Night) o.Lit = false;
            else if (o.Setting == "underground") o.Lit = false;
            else if (o.Setting != "unknown") o.Lit = true;

            var sz = item["size"];
            var comp = thing ? SizeFromComponent(item["components"]["size"]) : null;
            if (sz.IsString && d["sizes"].Has(sz.Str())) o.SizeClass = sz.Str();
            else if (comp != null) o.SizeClass = comp;
            else
            {
                // a size word before another word is an adjective ("giant rat"): one step from the usual size;
                // as the last word ("a giant") it is the size itself. Name first, then description.
                // the usual size: of a noun we know ("golem" large, "rat" small), else of its like
                string NounBase(List<string> ws)
                {
                    foreach (var w in ws)
                    {
                        var s = Find(nounSize, w) ?? (w.Length > 1 && w.EndsWith("s") ? Find(nounSize, w.Substring(0, w.Length - 1)) : null);
                        if (s != null) return s;
                    }
                    return null;
                }
                string baseSize = NounBase(N) ?? NounBase(Dw) ?? (o.Like != null && d["size_by_like"].Has(o.Like) ? d["size_by_like"][o.Like].Str() : null);
                var order = d["size_order"].Items.Select(x => x.Str()).ToList();
                foreach (var Lw in new[] { N, Dw })
                {
                    int i = Lw.FindIndex(x => Find(sizeOf, x) != null);
                    if (i < 0) continue;
                    var own = Find(sizeOf, Lw[i]);
                    if (i == Lw.Count - 1) o.SizeClass = own;
                    else
                    {
                        int b = order.IndexOf(baseSize ?? "medium");
                        o.SizeClass = order[Math.Max(b - 1, Math.Min(b + 1, order.IndexOf(own)))];
                    }
                    break;
                }
                if (o.SizeClass == null) o.SizeClass = baseSize;
            }
            // behavior words: a word's `from` matches a word, or like:/size:/setting:/prop: of this note
            var keys = new HashSet<string>(all, StringComparer.Ordinal) { "setting:" + o.Setting };
            if (o.Like != null) keys.Add("like:" + o.Like);
            if (o.SizeClass != null) keys.Add("size:" + o.SizeClass);
            foreach (var p in o.Props) keys.Add("prop:" + p);
            o.Suggests = d["behaviors"].Fields.Select(kv => kv.Key).OrderBy(k => k, StringComparer.Ordinal)
                .Where(b => d["behaviors"][b].Items.Any(f => keys.Contains(f.Str()))).ToList();
            return o;
        }
    }
}
