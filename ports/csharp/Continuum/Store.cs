// Continuum for C#: fetch and publish as pure steps; your own HTTP code (UnityWebRequest, HttpClient, ...) does the
// network (conformance section store). Same rules as packages/world/src/store.ts. Testnet only by default.
using System;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text;

namespace Continuum
{
    public sealed class StoreConfig
    {
        public string Aggregator = "https://aggregator.walrus-testnet.walrus.space";
        public string Publisher = "https://walrus-testnet-publisher.nodes.guru";
        public string Graphql = "https://graphql.testnet.sui.io/graphql";
        public int MaxEpochs = 53;  // testnet stores at most 53 epochs (days) ahead
        public int RenewWithin = 7; // re-store when a blob ends within this many epochs
    }
    public sealed class HttpRequest { public string Method, Url; public byte[] Body; public List<KeyValuePair<string, string>> Headers = new List<KeyValuePair<string, string>>(); }
    public sealed class StoreStep { public bool Ok; public string Error, Step; public HttpRequest Request; }
    public sealed class Uploaded { public bool Ok; public string Error, Ref, BlobId; public long? EndEpoch; public bool Fresh; }
    public sealed class StoredFile { public string Sha256, Ref; public long? EndEpoch; }
    public sealed class PlanItem { public string Name, Action; } // upload, renew or keep

    public static class Store
    {
        const string Walrus = "walrus:[A-Za-z0-9_-]{43}", Blob = "[A-Za-z0-9_-]{43}", Sui = "sui:0x[0-9a-fA-F]{1,64}", Https = @"https://[^\s#]+";
        public const string RefError = "not a fetchable reference (walrus:, sui: or https://)";

        /// <summary>walrus:&lt;blob id&gt;, sui:&lt;ContentRef id&gt;, or https://…</summary>
        public static bool IsFetchableRef(string r) => r != null && r.Length <= Limits.Ref && (Re.Match(r, Walrus) || Re.Match(r, Sui) || Re.Match(r, Https));

        /// <summary>The first request for a reference: walrus:/https: GET the record ("record"); sui: POSTs a GraphQL query ("content-ref").</summary>
        public static StoreStep RefRequest(string r, StoreConfig cfg = null)
        {
            cfg = cfg ?? new StoreConfig();
            if (!IsFetchableRef(r)) return new StoreStep { Error = RefError };
            var s = new StoreStep { Ok = true, Step = "record", Request = new HttpRequest { Method = "GET" } };
            if (Re.Match(r, Walrus)) s.Request.Url = cfg.Aggregator + "/v1/blobs/" + r.Substring(7);
            else if (Re.Match(r, Sui))
            {
                s.Step = "content-ref"; s.Request.Method = "POST"; s.Request.Url = cfg.Graphql;
                s.Request.Body = Encoding.UTF8.GetBytes(Json.Object().Set("query", "{ object(address: \"" + r.Substring(4) + "\") { asMoveObject { contents { json } } } }").Stringify());
                s.Request.Headers.Add(new KeyValuePair<string, string>("content-type", "application/json"));
            }
            else s.Request.Url = r;
            return s;
        }
        /// <summary>Read a ContentRef's GraphQL answer: the walrus: reference of the record it points at (null + error otherwise).</summary>
        public static string SuiBlob(string answer, out string error)
        {
            error = null;
            if (!Json.TryParse(answer, out var j)) { error = "answer is not JSON"; return null; }
            var b = j["data"]["object"]["asMoveObject"]["contents"]["json"]["blob_id"];
            if (!b.IsString || !Re.Match(b.Text, Blob)) { error = "not a ContentRef with a blob_id"; return null; }
            return "walrus:" + b.Text;
        }
        /// <summary>Check a fetched record's answer before parsing: 2xx and at most 512 KB. Null if fine, else why.</summary>
        public static string RecordAnswer(int status, long bytes)
        {
            if (status < 200 || status >= 300) return "HTTP " + status;
            if (bytes > Limits.Bytes) return "over " + Limits.Bytes + " bytes";
            return null;
        }
        /// <summary>The chunk records a world points at, in order: (chunk id, ref).</summary>
        public static List<KeyValuePair<string, string>> ChunkRefs(Json world)
        {
            var o = new List<KeyValuePair<string, string>>();
            foreach (var c in world["body"]["chunks"].Items) if (c["id"].IsString && c["ref"].IsString && IsFetchableRef(c["ref"].Text)) o.Add(new KeyValuePair<string, string>(c["id"].Text, c["ref"].Text));
            return o;
        }
        /// <summary>The upload request for one file: PUT its bytes (set Request.Body) to the publisher.</summary>
        public static StoreStep UploadRequest(double epochs, StoreConfig cfg = null)
        {
            cfg = cfg ?? new StoreConfig();
            if (!(Math.Floor(epochs) == epochs && epochs >= 1 && epochs <= cfg.MaxEpochs)) return new StoreStep { Error = "epochs must be 1 to " + cfg.MaxEpochs };
            return new StoreStep { Ok = true, Request = new HttpRequest { Method = "PUT", Url = cfg.Publisher + "/v1/blobs?epochs=" + (long)epochs } };
        }
        static bool Truthy(Json v) => v != null && !(v.IsNull || (v.IsBool && !v.Bool) || (v.IsNumber && (v.Number == 0 || double.IsNaN(v.Number))) || (v.IsString && v.Text.Length == 0));
        /// <summary>Read the publisher's answer: the blob's reference and end epoch; Fresh is false when those bytes were already stored.</summary>
        public static Uploaded UploadAnswer(int status, string answer)
        {
            if (status < 200 || status >= 300) return new Uploaded { Error = "HTTP " + status };
            if (!Json.TryParse(answer, out var j)) return new Uploaded { Error = "answer is not JSON" };
            var fresh = j["newlyCreated"].Get("blobObject");
            bool isFresh = Truthy(fresh);
            var id = isFresh ? fresh["blobId"] : j["alreadyCertified"]["blobId"];
            if (!id.IsString || !Re.Match(id.Text, Blob)) return new Uploaded { Error = "no blob id in the answer" };
            var end = isFresh ? fresh["storage"]["endEpoch"] : j["alreadyCertified"]["endEpoch"];
            return new Uploaded { Ok = true, BlobId = id.Text, Ref = "walrus:" + id.Text, Fresh = isFresh, EndEpoch = end.IsInteger ? (long?)end.Number : null };
        }
        /// <summary>What to send when publishing again, per file (name, sha256): upload if new or changed; renew if it ends within RenewWithin epochs (or unknown); else keep.</summary>
        public static List<PlanItem> PublishPlan(IList<KeyValuePair<string, string>> files, IDictionary<string, StoredFile> stored, long epoch, StoreConfig cfg = null)
        {
            cfg = cfg ?? new StoreConfig();
            var o = new List<PlanItem>();
            foreach (var f in files)
            {
                if (!stored.TryGetValue(f.Key, out var s) || s.Sha256 != f.Value) o.Add(new PlanItem { Name = f.Key, Action = "upload" });
                else if (s.EndEpoch == null || s.EndEpoch.Value - epoch <= cfg.RenewWithin) o.Add(new PlanItem { Name = f.Key, Action = "renew" });
                else o.Add(new PlanItem { Name = f.Key, Action = "keep" });
            }
            return o;
        }
        static bool Same(Json a, Json b) // JavaScript ===
        {
            if (a == null || b == null) return a == null && b == null;
            if (a.Type != b.Type) return false;
            switch (a.Type) { case JsonType.Null: return true; case JsonType.Bool: return a.Bool == b.Bool; case JsonType.Number: return a.Number == b.Number; case JsonType.String: return a.Text == b.Text; default: return false; }
        }
        /// <summary>A new version of a record: same game, kind and id; origin.supersedes = the version it replaces; parent kept. Null + error if not.</summary>
        public static Json Supersede(Json next, Json previous, string previousRef, out string error)
        {
            error = null;
            if (!IsFetchableRef(previousRef)) { error = "previous reference is not fetchable"; return null; }
            if (next == null || previous == null || !(next.IsObject || next.IsArray) || !(previous.IsObject || previous.IsArray)) { error = "records must be objects"; return null; }
            foreach (var k in new[] { "game", "kind", "id" }) if (!Same(next.Get(k), previous.Get(k))) { error = "different " + k + ": a new record, not a version"; return null; }
            var pp = previous["origin"].Get("parent");
            var prevParent = pp != null && !pp.IsNull ? pp : new Json();
            var rec = Json.Parse(next.Stringify());
            var origin = rec.Get("origin");
            if (origin == null || !(origin.IsObject || origin.IsArray)) { error = "record has no origin"; return null; }
            var np = origin.Get("parent");
            var nextParent = np != null && !np.IsNull ? np : new Json();
            if (!Same(nextParent, prevParent)) { error = "parent changed: keep the same parent in every version"; return null; }
            if (origin.IsObject) origin.Set("supersedes", previousRef);
            return rec;
        }
        /// <summary>SHA-256 of bytes, base64url without padding (43 characters): what PublishPlan compares.</summary>
        public static string Sha256B64Url(byte[] data) { using (var h = SHA256.Create()) return Base64Url.Encode(h.ComputeHash(data)); }

        // ---- the same steps run through your HTTP function (sync here; wrap your async HTTP as you like)
        public sealed class HttpResponse { public int Status; public byte[] Body = new byte[0]; }
        public sealed class Fetched { public bool Ok; public string Error, Text; public List<string> KnownRefs = new List<string>(); }
        /// <summary>Fetch a record's text by reference (walrus:, sui: via its ContentRef, https:), capped at 512 KB. Validate it next: it's untrusted.</summary>
        public static Fetched FetchRecord(string r, Func<HttpRequest, HttpResponse> http, StoreConfig cfg = null)
        {
            var f = new Fetched(); var s = RefRequest(r, cfg);
            if (!s.Ok) { f.Error = s.Error; return f; }
            f.KnownRefs.Add(r);
            if (s.Step == "content-ref")
            {
                var a = http(s.Request);
                if (a.Status < 200 || a.Status >= 300) { f.Error = "HTTP " + a.Status; return f; }
                var w = SuiBlob(Encoding.UTF8.GetString(a.Body), out var err);
                if (w == null) { f.Error = err; return f; }
                f.KnownRefs.Add(w);
                s = RefRequest(w, cfg);
            }
            var resp = http(s.Request);
            var bad = RecordAnswer(resp.Status, resp.Body.LongLength);
            if (bad != null) { f.Error = bad; return f; }
            f.Ok = true; f.Text = Encoding.UTF8.GetString(resp.Body); return f;
        }
        /// <summary>Store bytes on Walrus through the publisher. Same bytes, same blob id: uploading again only extends storage.</summary>
        public static Uploaded Upload(byte[] bytes, int epochs, Func<HttpRequest, HttpResponse> http, StoreConfig cfg = null)
        {
            var s = UploadRequest(epochs, cfg);
            if (!s.Ok) return new Uploaded { Error = s.Error };
            s.Request.Body = bytes;
            var r = http(s.Request);
            return UploadAnswer(r.Status, Encoding.UTF8.GetString(r.Body));
        }
    }
}
