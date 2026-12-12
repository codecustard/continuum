// Write a feed (continuum.feed/0) for a folder of your records, so the catalog can list them without a pull
// request per record: every continuum.content/0 .json file under the folder, by relative path, with the sha256
// of its bytes. Host the folder anywhere (https), register the feed's URL once (docs/catalog.md#get-listed).
// Same bytes as packages/world/bin/write-feed.ts, ContinuumRecords.write_feed and continuum::write_feed.
//   var r = Feed.Write("published", "Your name", "your-game");   // writes published/feed.json
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;

namespace Continuum
{
    public static class Feed
    {
        public sealed class Result { public bool Ok; public string Error, Path; public int Records; public List<string> Skipped = new List<string>(); }

        public static Result Write(string folder, string publisher, string game, string output = null)
        {
            var res = new Result { Path = output ?? System.IO.Path.Combine(folder, "feed.json") };
            string skip = System.IO.Path.GetFullPath(res.Path);
            var files = Directory.GetFiles(folder, "*.json", SearchOption.AllDirectories)
                .Where(f => System.IO.Path.GetFullPath(f) != skip)
                .Select(f => System.IO.Path.GetRelativePath(folder, f).Replace('\\', '/'))
                .OrderBy(f => f, StringComparer.Ordinal).ToList();
            var records = Json.Array();
            foreach (var rel in files)
            {
                var bytes = File.ReadAllBytes(System.IO.Path.Combine(folder, rel));
                Json r;
                try { r = Json.Parse(Encoding.UTF8.GetString(bytes)); } catch { continue; }
                if (r["schema"].Str() != "continuum.content/0") continue; // not a record
                if (bytes.Length > 512 * 1024) { res.Skipped.Add(rel + ": over 512 KB"); continue; }
                if (r["game"].Str() != game) { res.Skipped.Add(rel + ": game is " + r["game"].Str() + ", not " + game); continue; }
                records.Add(Json.Object().Set("url", rel).Set("hash", "sha256-" + Store.Sha256B64Url(bytes)));
            }
            if (records.Items.Count > 500) { res.Error = records.Items.Count + " records; a feed lists at most 500"; return res; }
            var feed = Json.Object().Set("feed", "continuum.feed/0").Set("publisher", publisher).Set("game", game).Set("records", records);
            File.WriteAllText(res.Path, feed.Stringify() + "\n", new UTF8Encoding(false));
            res.Records = records.Items.Count; res.Ok = true;
            return res;
        }
    }
}
