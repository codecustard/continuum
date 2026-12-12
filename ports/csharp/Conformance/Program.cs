// Runs the conformance kit against the C# library: every section the C++ header passes.
// dotnet run --project ports/csharp/Conformance -- conformance
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using Continuum;

static class Program
{
    static string dir = "conformance";
    static int failed;
    static Json Load(string rel) => Json.Parse(File.ReadAllText(Path.Combine(dir, rel)));
    static void Report(string name, List<(string, bool)> res)
    {
        int pass = res.Count(r => r.Item2);
        if (pass != res.Count) failed++;
        Console.WriteLine((pass == res.Count ? "pass  " : "FAIL  ") + name + ": " + pass + "/" + res.Count);
        foreach (var r in res.Where(r => !r.Item2).Take(5)) Console.WriteLine("        " + r.Item1);
    }
    static bool Try(Func<bool> f) { try { return f(); } catch (Exception e) { Console.WriteLine("        " + e.Message); return false; } }
    static byte[] Unhex(string h) { var o = new byte[h.Length / 2]; for (int i = 0; i < o.Length; i++) o[i] = Convert.ToByte(h.Substring(2 * i, 2), 16); return o; }
    static bool CellEq(Cell c, Json j) => c.X == (long)j["x"].Num() && c.Y == (long)j["y"].Num();
    static bool RectEq(Rect r, Json j, bool named) => (!named || r.Place == j["place"].Str()) && r.X == (long)j["x"].Num() && r.Y == (long)j["y"].Num() && r.W == (long)j["w"].Num() && r.H == (long)j["h"].Num();
    static bool LayoutEq(WorldLayout L, Json e)
    {
        if (e["layout"].Str() != "continuum.layout/0") return false;
        var ep = e["places"].Items; if (ep.Count != L.Places.Count) return false;
        for (int i = 0; i < ep.Count; i++) if (!RectEq(L.Places[i], ep[i], true)) return false;
        var pa = e["paths"].Items; if (pa.Count != L.Paths.Count) return false;
        for (int i = 0; i < pa.Count; i++)
        {
            if (L.Paths[i].From != pa[i]["from"].Str() || L.Paths[i].To != pa[i]["to"].Str()) return false;
            var pts = pa[i]["points"].Items; if (pts.Count != L.Paths[i].Points.Count) return false;
            for (int k = 0; k < pts.Count; k++) if (!CellEq(L.Paths[i].Points[k], pts[k])) return false;
        }
        var th = e["things"].Items; if (th.Count != L.Things.Count) return false;
        for (int i = 0; i < th.Count; i++)
        {
            var t = L.Things[i]; var j = th[i];
            if (t.Place != j["place"].Str() || t.Id != j["id"].Str() || t.Kind != j["kind"].Str() || t.As != j["as"].Str() || (t.Is ?? "") != j["is"].Str("")) return false;
            if (t.Radius != (long)j["radius"].Num(-1)) return false;
            var cs = j["cells"].Items; if (cs.Count != t.Cells.Count) return false;
            for (int k = 0; k < cs.Count; k++) if (!CellEq(t.Cells[k], cs[k])) return false;
        }
        return RectEq(L.Bounds, e["bounds"], false);
    }
    static bool GridMatches(VoxelGrid g, Json e)
    {
        var text = new StringBuilder(); long count = 0; var used = new SortedSet<string>(StringComparer.Ordinal);
        for (int y = 0; y < g.Sy; y++) for (int z = 0; z < g.Sz; z++) for (int x = 0; x < g.Sx; x++)
                {
                    byte c = g.At(x, y, z); if (c == 0) continue;
                    string hex = Model.HexColor(g.Palette[c - 1]);
                    text.Append(x).Append(',').Append(y).Append(',').Append(z).Append(',').Append(hex).Append(';'); count++; used.Add(hex);
                }
        var sz = e["size"].Items;
        if (sz.Count != 3 || g.Sx != (int)sz[0].Num() || g.Sy != (int)sz[1].Num() || g.Sz != (int)sz[2].Num()) return false;
        if (count != (long)e["count"].Num() || Rules.Fnv1a32(text.ToString()) != (uint)e["cells"].Num()) return false;
        return e["colors"].Items.Select(c => c.Str()).SequenceEqual(used);
    }

    static int Main(string[] args)
    {
        if (args.Length > 0) dir = args[0];
        var res = new List<(string, bool)>();
        foreach (var c in Load("cases/hash.json")["cases"].Items) res.Add((c["name"].Str(), Rules.Fnv1a32(c["input"].Str()) == (uint)c["expect"].Num()));
        Report("hash", res);

        res = new List<(string, bool)>();
        var worlds = new Dictionary<string, Json>();
        foreach (var c in Load("cases/roll.json")["cases"].Items)
        {
            string wf = c["input"]["world"].Str();
            if (!worlds.ContainsKey(wf)) worlds[wf] = Load(wf);
            res.Add((c["name"].Str(), Try(() =>
            {
                var o = Rules.Roll(worlds[wf], c["input"]["table"].Str(), c["input"]["seed"].Str());
                var e = c["expect"];
                bool ok = o.Entry == (int)e["entry"].Num() && o.Nothing == e["nothing"].IsTrue;
                ok = ok && (e["size"].IsNumber ? o.HasSize && o.Size == (long)e["size"].Num() : !o.HasSize);
                return ok && (o.Variant ?? "") == e["variant"].Str("");
            })));
        }
        Report("roll", res);

        res = new List<(string, bool)>();
        var mine = new Dictionary<string, int>
        {
            ["bytes"] = Limits.Bytes, ["slug"] = Limits.Slug, ["id"] = Limits.Id, ["author"] = Limits.Author, ["ref"] = Limits.Ref, ["hintText"] = Limits.HintText,
            ["palette"] = Limits.Palette, ["assets"] = Limits.Assets, ["assetName"] = Limits.AssetName, ["places"] = Limits.Places, ["thingsPerPlace"] = Limits.ThingsPerPlace,
            ["exitsPerPlace"] = Limits.ExitsPerPlace, ["doors"] = Limits.Doors, ["entriesPerTable"] = Limits.EntriesPerTable, ["description"] = Limits.Description,
            ["name"] = Limits.Name, ["components"] = Limits.Components, ["componentBytes"] = Limits.ComponentBytes,
        };
        foreach (var c in Load("cases/caps.json")["cases"].Items) res.Add((c["name"].Str(), mine.TryGetValue(c["input"].Str(), out var v) && v == (int)c["expect"].Num()));
        Report("caps", res);

        void Section(string name, string file, Func<Json, Validation> f)
        {
            var r = new List<(string, bool)>();
            foreach (var c in Load(file)["cases"].Items) r.Add((c["name"].Str(), Try(() => f(c["input"]).Ok == c["expect"]["ok"].IsTrue)));
            Report(name, r);
        }
        Section("envelope", "cases/envelope.json", i => Validator.Envelope(Load(i["record"].Str())));
        Section("world-validate", "cases/world-validate.json", i => Validator.World(Load(i["world"].Str())));
        Section("thing-validate", "cases/thing-validate.json", i => Validator.Thing(Load(i["record"].Str())));
        Section("encounter-validate", "cases/encounter-validate.json", i => Validator.Encounter(Load(i["record"].Str())));
        Section("chunk-validate", "cases/chunk-validate.json", i => Validator.Chunk(Load(i["record"].Str()), Load(i["world"].Str())));
        Section("credit", "cases/credit.json", i => Validator.Thing(i["record"]));
        {
            var r = new List<(string, bool)>();
            foreach (var c in Load("cases/place-like.json")["cases"].Items) r.Add((c["name"].Str(), Try(() =>
            {
                var rec = c["input"]["record"];
                if (Validator.World(rec).Ok != c["expect"]["ok"].IsTrue) return false;
                var pls = rec["body"]["places"].Items; var want = c["expect"]["settings"].Items;
                if (pls.Count != want.Count) return false;
                for (int k = 0; k < pls.Count; k++) if (Validator.PlaceSetting(pls[k]) != (want[k].IsNull ? null : want[k].Str())) return false;
                return true;
            })));
            Report("place-like", r);
        }
        {
            var r = new List<(string, bool)>();
            foreach (var c in Load("cases/picture.json")["cases"].Items) r.Add((c["name"].Str(), Try(() =>
            {
                var v = Validator.Thing(Load(c["input"]["record"].Str()));
                return v.Ok == c["expect"]["ok"].IsTrue && !v.Warnings.Exists(w => w.Path.Contains("[\"picture\"]")) == c["expect"]["picture_usable"].IsTrue;
            })));
            Report("picture", r);
        }

        res = new List<(string, bool)>();
        foreach (var c in Load("cases/license.json")["cases"].Items)
            res.Add((c["name"].Str(), Rules.IsLicense(c["input"]) == c["expect"]["valid"].IsTrue && Rules.ReuseOf(c["input"]) == c["expect"]["reuse"].Str()));
        Report("license", res);

        res = new List<(string, bool)>();
        foreach (var c in Load("cases/layout.json")["cases"].Items) res.Add((c["name"].Str(), Try(() => LayoutEq(Layout.Of(c["input"]), c["expect"]))));
        Report("layout", res);

        res = new List<(string, bool)>();
        foreach (var c in Load("cases/meaning.json")["cases"].Items)
            res.Add((c["name"].Str(), Try(() =>
            {
                var i = c["input"];
                var m = Meaning.Of(i["item"], i["world"].IsObject ? i["world"] : null);
                foreach (var kv in c["expect"].Fields)
                {
                    var v = kv.Value;
                    bool ok = kv.Key switch
                    {
                        "setting" => m.Setting == v.Str(),
                        "lit" => m.Lit == (v.IsNull ? (bool?)null : v.IsTrue),
                        "night" => m.Night == v.IsTrue,
                        "like" => (m.Like ?? "") == v.Str(""),
                        "size_class" => (m.SizeClass ?? "") == v.Str(""),
                        "props" => m.Props.SequenceEqual(v.Items.Select(x => x.Str())),
                        "suggests" => m.Suggests.SequenceEqual(v.Items.Select(x => x.Str())),
                        _ => false,
                    };
                    if (!ok) { Console.WriteLine("        " + c["name"].Str() + ": " + kv.Key); return false; }
                }
                return true;
            })));
        Report("meaning", res);

        res = new List<(string, bool)>();
        foreach (var c in Load("cases/model-read.json")["cases"].Items)
        {
            var i = c["input"];
            res.Add((c["name"].Str(), Try(() =>
            {
                var r = c["group"].Str() == "vox" ? Model.ReadVox(Convert.FromBase64String(i["vox"].Str()), i["up"].Str("y")) : Model.GlbToVoxels(Convert.FromBase64String(i["glb"].Str()), i["cell_m"].Num());
                bool want = c["expect"]["ok"].IsTrue;
                return r.Ok == want && (!want || GridMatches(r.Grid, c["expect"]));
            })));
        }
        Report("model-read", res);

        res = new List<(string, bool)>();
        foreach (var c in Load("cases/store.json")["cases"].Items)
        {
            var i = c["input"]; var e = c["expect"]; string g = c["group"].Str();
            res.Add((g + ": " + c["name"].Str(), Try(() =>
            {
                var cfg = new StoreConfig(); var cj = i["config"];
                if (cj.IsObject)
                {
                    if (cj["aggregator"].IsString) cfg.Aggregator = cj["aggregator"].Text;
                    if (cj["publisher"].IsString) cfg.Publisher = cj["publisher"].Text;
                    if (cj["graphql"].IsString) cfg.Graphql = cj["graphql"].Text;
                    if (cj["renewWithin"].IsNumber) cfg.RenewWithin = (int)cj["renewWithin"].Number;
                }
                bool want = !(e.IsObject && e["ok"].IsBool && !e["ok"].Bool);
                switch (g)
                {
                    case "ref-request":
                        {
                            var s = i["ref"].IsString ? Store.RefRequest(i["ref"].Text, cfg) : new StoreStep();
                            if (s.Ok != want) return false;
                            if (!want) return true;
                            bool ok = s.Step == e["step"].Str() && s.Request.Method == e["method"].Str() && s.Request.Url == e["url"].Str()
                                && (s.Request.Body == null ? "" : Encoding.UTF8.GetString(s.Request.Body)) == e["body"].Str("") && s.Request.Headers.Count == e["headers"].Fields.Count;
                            return ok && s.Request.Headers.All(h => e["headers"][h.Key].Str() == h.Value);
                        }
                    case "sui-answer": { var r = Store.SuiBlob(i.Str(), out _); return (r != null) == want && (!want || r == e["ref"].Str()); }
                    case "record-answer": return (Store.RecordAnswer((int)i["status"].Num(), (long)i["bytes"].Num()) == null) == want;
                    case "chunks": { var cr = Store.ChunkRefs(i); return cr.Count == e.Items.Count && cr.Select((x, k) => x.Key == e[k]["id"].Str() && x.Value == e[k]["ref"].Str()).All(b => b); }
                    case "upload-request": { var s = Store.UploadRequest(i["epochs"].Num(), cfg); return s.Ok == want && (!want || (s.Request.Method == e["method"].Str() && s.Request.Url == e["url"].Str())); }
                    case "upload-answer":
                        {
                            var u = Store.UploadAnswer((int)i["status"].Num(), i["answer"].Str());
                            return u.Ok == want && (!want || (u.Ref == e["ref"].Str() && u.BlobId == e["blobId"].Str() && u.Fresh == e["fresh"].IsTrue && (e["endEpoch"].IsNull ? u.EndEpoch == null : u.EndEpoch == (long)e["endEpoch"].Num())));
                        }
                    case "plan":
                        {
                            var files = i["files"].Items.Select(f => new KeyValuePair<string, string>(f["name"].Str(), f["sha256"].Str())).ToList();
                            var stored = new Dictionary<string, StoredFile>();
                            foreach (var kv in i["stored"].Fields) stored[kv.Key] = new StoredFile { Sha256 = kv.Value["sha256"].Str(), Ref = kv.Value["ref"].Str(), EndEpoch = kv.Value["endEpoch"].IsInteger ? (long?)kv.Value["endEpoch"].Number : null };
                            var p = Store.PublishPlan(files, stored, (long)i["epoch"].Num(), cfg);
                            return p.Count == e.Items.Count && p.Select((x, k) => x.Name == e[k]["name"].Str() && x.Action == e[k]["action"].Str()).All(b => b);
                        }
                    case "supersede":
                        {
                            var r = Store.Supersede(i["next"], i["previous"], i["ref"].Str(), out _);
                            return (r != null) == want && (!want || r["origin"].Stringify() == e["origin"].Stringify());
                        }
                    case "sha256": return Store.Sha256B64Url(Encoding.UTF8.GetBytes(i.Str())) == e.Str();
                }
                return false;
            })));
        }
        Report("store", res);

        res = new List<(string, bool)>();
        foreach (var c in Load("cases/ed25519.json")["cases"].Items)
        {
            var i = c["input"];
            res.Add((c["name"].Str(), Ed25519.Verify(Unhex(i["pub"].Str()), Unhex(i["msg"].Str()), Unhex(i["sig"].Str())) == c["expect"].IsTrue));
        }
        Report("ed25519", res);

        res = new List<(string, bool)>();
        foreach (var c in Load("cases/witness-message.json")["cases"].Items)
        {
            var i = c["input"];
            res.Add((c["name"].Str(), ServerMode.WitnessMessage(i["world"].Str(), i["handle"].Str(), i["verb"].Str(), i["target"].Str(""), i["seed"].Str(), i["at"].Str()) == c["expect"].Str()));
        }
        Report("witness-message", res);

        res = new List<(string, bool)>();
        var sr = Load("cases/server-relay.json");
        foreach (var c in sr["cases"].Items)
        {
            var i = c["input"]; var e = c["expect"]; string g = c["group"].Str();
            res.Add((g + ": " + c["name"].Str(), Try(() =>
            {
                switch (g)
                {
                    case "message": return ServerMode.Message(i["place"].Str(), i["from"].Str(), (long)i["n"].Num(), i["at"].Str(), i["body"].Str()) == e.Str();
                    case "envelope":
                        {
                            var r = ServerMode.CheckEnvelope(i["envelope"], sr["place"], i["last_n"].IsNumber ? (long)i["last_n"].Number : -1);
                            return r.Ok == e["ok"].IsTrue && (r.Ok ? r.T == e["t"].Str() : r.Error == e["error"].Str());
                        }
                    case "visitor": return ServerMode.VisitorAction(ServerMode.VisitorRules(i["rules"]), i["message"]) == e.Str();
                    case "address": return (ServerMode.PlayerAddress(i["id"].Str(), i["server"].Str()) ?? "") == (e.IsNull ? "" : e.Str());
                    case "home": return (ServerMode.HomeServer(i.Str()) ?? "") == (e.IsNull ? "" : e.Str());
                    case "join":
                        {
                            var r = ServerMode.CheckJoin(i["body"], i["at"].Str(), i["nonce"].Str(), ServerMode.UnixTime(i["now"].Str()).Value, i["legacy"].IsTrue);
                            return (r == null) == e["ok"].IsTrue && (r == null || r == e["error"].Str());
                        }
                    case "travel": return ServerMode.CanTravel(i["link"], i["opens"].Items.Select(o => o.Str())) == e.IsTrue;
                    case "same-roll":
                        {
                            var w = Load(i["world"].Str());
                            return i["servers"].Items.All(_ => { var o = Rules.Roll(w, i["table"].Str(), i["seed"].Str()); return o.Entry == (int)e["entry"].Num() && (e["size"].IsNumber ? o.HasSize && o.Size == (long)e["size"].Num() : !o.HasSize); });
                        }
                }
                return false;
            })));
        }
        Report("server-relay", res);
        return failed == 0 ? 0 : 1;
    }
}
