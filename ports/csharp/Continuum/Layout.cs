// Continuum for C#: lay a world out on a grid (docs/layout.md, continuum.layout/0). Same rules as packages/world.
using System;
using System.Collections.Generic;
using System.Linq;

namespace Continuum
{
    public struct Cell { public long X, Y; public Cell(long x, long y) { X = x; Y = y; } }
    public struct Rect { public string Place; public long X, Y, W, H; }
    public sealed class GridPath { public string From, To; public List<Cell> Points = new List<Cell>(); }
    public sealed class Placed
    {
        public string Place, Id, Kind, As, Is; // Kind: "thing" | "door"; As: core noun, "door" or "marker"; Is: null for doors
        public List<Cell> Cells = new List<Cell>();
        public long Radius = -1;               // area nouns (water, ground) only
    }
    public sealed class WorldLayout { public List<Rect> Places = new List<Rect>(); public List<GridPath> Paths = new List<GridPath>(); public List<Placed> Things = new List<Placed>(); public Rect Bounds; }

    public static class Layout
    {
        static readonly HashSet<string> Nouns = new HashSet<string> { "ground", "water", "path", "structure", "plant", "rock", "item", "creature", "npc", "container", "seat", "light", "sign" };
        public static bool CoreNoun(string n) => n != null && Nouns.Contains(n);

        public static WorldLayout Of(Json world)
        {
            const long Gap = 6, Tries = 64;
            var b = world["body"];
            var places = b["places"].Items;
            if (places.Count == 0) throw new ArgumentException("world has no places");
            var byId = new Dictionary<string, Json>();
            foreach (var p in places) byId[p["id"].Str()] = p;
            long Side(string id) { var s = byId[id]["size"].Str(); return s == "small" ? 12 : s == "large" ? 32 : 20; }
            var rects = new Dictionary<string, Rect>();
            var order = new List<string>();
            bool Overlaps(Rect a, Rect c) => a.X < c.X + c.W + Gap && c.X < a.X + a.W + Gap && a.Y < c.Y + c.H + Gap && c.Y < a.Y + a.H + Gap;
            bool FreeSpot(Rect r) { foreach (var kv in rects) if (Overlaps(r, kv.Value)) return false; return true; }
            Cell Center(Rect r) => new Cell(r.X + r.W / 2, r.Y + r.H / 2);
            void Dir(string d, out long dx, out long dy)
            {
                dx = 1; dy = 0;
                if (d == "n" || d == "up") { dx = 0; dy = -1; } else if (d == "s" || d == "down") { dx = 0; dy = 1; }
                else if (d == "w" || d == "out") { dx = -1; dy = 0; }
            }
            string start = b["start"].Str();
            if (!byId.ContainsKey(start)) start = places[0]["id"].Str();
            rects[start] = new Rect { Place = start, X = 0, Y = 0, W = Side(start), H = Side(start) };
            order.Add(start);
            var edges = new List<KeyValuePair<string, string>>();
            for (int i = 0; i < order.Count; i++)
            {
                var from = rects[order[i]];
                foreach (var ex in byId[order[i]]["exits"].Items)
                {
                    string to = ex["to"].Str();
                    if (!byId.ContainsKey(to)) continue;
                    edges.Add(new KeyValuePair<string, string>(order[i], to));
                    if (rects.ContainsKey(to)) continue;
                    Dir(ex["dir"].Str(), out long dx, out long dy);
                    long s = Side(to);
                    var c = Center(from);
                    var r = new Rect
                    {
                        Place = to, W = s, H = s,
                        X = dx > 0 ? from.X + from.W + Gap : dx < 0 ? from.X - Gap - s : c.X - s / 2,
                        Y = dy > 0 ? from.Y + from.H + Gap : dy < 0 ? from.Y - Gap - s : c.Y - s / 2,
                    };
                    for (long t = 0; t < Tries && !FreeSpot(r); t++) { r.X += dx * (s + Gap); r.Y += dy * (s + Gap); }
                    rects[to] = r;
                    order.Add(to);
                }
            }
            var unplaced = places.Select(p => p["id"].Str()).Where(id => !rects.ContainsKey(id)).ToList();
            if (unplaced.Count > 0)
            {
                long x = long.MaxValue, y = long.MinValue;
                foreach (var kv in rects) { x = Math.Min(x, kv.Value.X); y = Math.Max(y, kv.Value.Y + kv.Value.H); }
                y += Gap;
                foreach (var id in unplaced) { long s = Side(id); rects[id] = new Rect { Place = id, X = x, Y = y, W = s, H = s }; order.Add(id); x += s + Gap; }
            }
            var L = new WorldLayout();
            var seen = new HashSet<string>();
            foreach (var e in edges)
            {
                string k = string.CompareOrdinal(e.Key, e.Value) < 0 ? e.Key + "\n" + e.Value : e.Value + "\n" + e.Key;
                if (!seen.Add(k)) continue;
                Cell p = Center(rects[e.Key]), q = Center(rects[e.Value]);
                var path = new GridPath { From = e.Key, To = e.Value };
                if (p.X == q.X || p.Y == q.Y) { path.Points.Add(p); path.Points.Add(q); } else { path.Points.Add(p); path.Points.Add(new Cell(q.X, p.Y)); path.Points.Add(q); }
                L.Paths.Add(path);
            }
            Cell At(Rect r, Json a)
            {
                double Clamp(double v) => v < 0 ? 0 : v > 1 ? 1 : v;
                return new Cell(r.X + (long)Math.Floor(Clamp(a["x"].Num()) * (r.W - 1) + 0.5), r.Y + (long)Math.Floor(Clamp(a["y"].Num()) * (r.H - 1) + 0.5));
            }
            foreach (var p in places)
            {
                var r = rects[p["id"].Str()];
                long loose = 0;
                foreach (var t in p["things"].Items)
                {
                    string isW = t["is"].Str(), like = t["like"].Str();
                    string asW = CoreNoun(isW) ? isW : CoreNoun(like) ? like : "marker";
                    Cell bse;
                    if (t.Has("at")) bse = At(r, t["at"]);
                    else { bse = new Cell(r.X + 2 + ((loose * 3) % (r.W - 4)), r.Y + 2 + ((loose * 3) / (r.W - 4)) * 3); loose++; }
                    long n = Math.Max(1, Math.Min((long)t["count"].Num(1), 64));
                    var pl = new Placed { Place = p["id"].Str(), Id = t["id"].Str(), Kind = "thing", As = asW, Is = isW };
                    for (long i = 0; i < n; i++) pl.Cells.Add(new Cell(Math.Min(r.X + r.W - 1, bse.X + 2 * (i % 4)), Math.Min(r.Y + r.H - 1, bse.Y + 2 * (i / 4))));
                    if (asW == "water" || asW == "ground") pl.Radius = Math.Min(r.W, r.H) / 3;
                    L.Things.Add(pl);
                }
            }
            foreach (var d in b["doors"].Items)
            {
                string place = d["place"].Str();
                if (!rects.ContainsKey(place)) continue;
                var r = rects[place];
                var pl = new Placed { Place = place, Id = d["id"].Str(), Kind = "door", As = "door", Is = null };
                pl.Cells.Add(d.Has("at") ? At(r, d["at"]) : Center(r));
                L.Things.Add(pl);
            }
            long x0 = long.MaxValue, y0 = long.MaxValue, x1 = long.MinValue, y1 = long.MinValue;
            foreach (var id in order) { var r = rects[id]; L.Places.Add(r); x0 = Math.Min(x0, r.X); y0 = Math.Min(y0, r.Y); x1 = Math.Max(x1, r.X + r.W); y1 = Math.Max(y1, r.Y + r.H); }
            L.Bounds = new Rect { Place = null, X = x0, Y = y0, W = x1 - x0, H = y1 - y0 };
            return L;
        }
    }
}
