// Write -> read round trips, a record built and checked, server envelopes, and a stdin mode for cross-checking
// Ed25519 against other implementations (ports/csharp/README.md).
using System;
using System.IO;
using System.Linq;
using System.Text;
using Continuum;

static class Program
{
    static int failed;
    static void Check(bool ok, string what) { Console.WriteLine((ok ? "ok   " : "FAIL ") + what); if (!ok) failed++; }
    static byte[] Unhex(string h) { if (h == "-") return new byte[0]; var o = new byte[h.Length / 2]; for (int i = 0; i < o.Length; i++) o[i] = Convert.ToByte(h.Substring(2 * i, 2), 16); return o; }
    static string Hex(byte[] b) => string.Concat(b.Select(x => x.ToString("x2")));

    static int Main(string[] args)
    {
        if (args.Length > 0 && args[0] == "ed25519-stdin")
        {   // S <seed hex> <msg hex|-> -> "<pub hex> <sig hex>";  V <pub> <msg|-> <sig> -> 1|0
            string line;
            while ((line = Console.ReadLine()) != null)
            {
                var p = line.Split(' ');
                if (p[0] == "S") { var sd = Unhex(p[1]); Console.WriteLine(Hex(Ed25519.PublicKey(sd)) + " " + Hex(Ed25519.Sign(sd, Unhex(p[2])))); }
                else Console.WriteLine(Ed25519.Verify(Unhex(p[1]), Unhex(p[2]), Unhex(p[3])) ? "1" : "0");
            }
            return 0;
        }
        // a red column with a grey cap and one grey cube off it (as ports/cpp/tests/write.cpp)
        var g = new VoxelGrid(4, 6, 2); g.Palette.Add(0xea6969); g.Palette.Add(0xc8c8cb);
        for (int y = 0; y < 5; y++) g.Set(1, y, 0, 1);
        g.Set(1, 5, 0, 2); g.Set(2, 5, 1, 2);
        var vox = Model.WriteVox(g); var glb = Model.WriteGlb(g, 0.03125f);
        var rv = Model.ReadVox(vox, "z");
        Check(rv.Ok && rv.Grid.Sx == 4 && rv.Grid.Sy == 6 && rv.Grid.Sz == 2 && rv.Grid.Cells.SequenceEqual(g.Cells) && rv.Grid.Palette[0] == 0xea6969, "ReadVox(WriteVox) gives the grid back");
        var rg = Model.GlbToVoxels(glb, 0.03125);
        bool same = rg.Ok && rg.Grid.Sx == 2 && rg.Grid.Sy == 6 && rg.Grid.Sz == 2;
        for (int y = 0; same && y < 6; y++) for (int z = 0; z < 2; z++) for (int x = 0; x < 2; x++)
                {
                    byte a = g.At(x + 1, y, z), b = rg.Grid.At(x, y, z);
                    if ((a != 0) != (b != 0) || (a != 0 && g.Palette[a - 1] != rg.Grid.Palette[b - 1])) same = false;
                }
        Check(same, "GlbToVoxels(WriteGlb) gives the voxels back");
        Check(!Model.ReadVox(Encoding.ASCII.GetBytes("not a vox")).Ok && !Model.GlbToVoxels(vox, 0.1).Ok, "wrong file type: an error, not a throw");
        if (args.Length > 0) { File.WriteAllBytes(Path.Combine(args[0], "cs.vox"), vox); File.WriteAllBytes(Path.Combine(args[0], "cs.glb"), glb); }

        var rec = Records.MakeThing(new ThingSpec
        {
            Game = "my-mmo", Id = "statue-1", Name = "Red column", Author = "p-1234", Published = "2026-12-09T20:00:00Z", License = "CC-BY-4.0",
            Is = "my-mmo/statue", Like = "structure", Description = "A red column with a grey cap.",
            Components = Json.Object().Set("model", Json.Object().Set("vox", "statue.vox").Set("glb", "statue.glb").Set("cell_m", 0.03125).Set("up", "z")),
            Assets = { new System.Collections.Generic.KeyValuePair<string, string>("statue.vox", "statue.vox"), new System.Collections.Generic.KeyValuePair<string, string>("statue.glb", "statue.glb") },
        });
        var v = Validator.Thing(rec);
        foreach (var e in v.Errors) Console.WriteLine("     " + e);
        Check(v.Ok, "MakeThing builds a valid thing record");

        var seed = Enumerable.Repeat((byte)5, 32).ToArray();
        var list = Json.Object().Set("schema", "continuum.place/0").Set("place", "suikoi/world:the-pond")
            .Set("servers", Json.Array(new[] { Json.Object().Set("name", "mmo").Set("key", Base64Url.Encode(Ed25519.PublicKey(seed))) }));
        var env = ServerMode.MakeEnvelope("suikoi/world:the-pond", "mmo", 4, "2026-12-09T20:00:00Z", "{\"t\":\"join\",\"visitors\":[\"wave\"]}", seed);
        Check(ServerMode.CheckEnvelope(env, list, 3).T == "join" && ServerMode.CheckEnvelope(env, list, 4).Error == "replay", "server envelope: signed here, accepted; same counter is a replay");
        Check(Json.NumberText(0.1) == "0.1" && Json.NumberText(1e21) == "1e+21" && Json.NumberText(1e-7) == "1e-7" && Json.NumberText(123456789012) == "123456789012" && Json.NumberText(-0.000001) == "-0.000001", "numbers written as JavaScript writes them");
        Console.WriteLine(failed == 0 ? "ALL OK" : "FAILED " + failed);
        return failed == 0 ? 0 : 1;
    }
}
