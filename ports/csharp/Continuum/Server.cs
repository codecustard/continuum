// Continuum for C#: server mode for the relay (draft proposal 0010): game servers in a shared place.
// Same rules as packages/world/src/server.ts. Walkthrough: docs/mmo.md.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;

namespace Continuum
{
    /// <summary>The result of checking one envelope: Ok and the body's T, or the first Error.</summary>
    public sealed class ServerCheck { public bool Ok; public string Error, T; public Json Body; }

    public static class ServerMode
    {
        public const int BodyBytes = 8 * 1024, PlayersPerServer = 64, VisitorVerbs = 32;
        const string Name = "[a-z0-9][a-z0-9-]{0,63}";
        const string Verb = "([a-z0-9][a-z0-9-]{0,63}/)?[a-z0-9][a-z0-9-]{0,63}";
        const string Rfc3339 = @"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,9})?(Z|[+-][0-9]{2}:[0-9]{2})";

        /// <summary>The exact text a server signs: these lines joined by "\n", the body last, as sent.</summary>
        public static string Message(string place, string from, long n, string at, string body) =>
            "continuum.server/0\n" + place + "\n" + from + "\n" + n.ToString(CultureInfo.InvariantCulture) + "\n" + at + "\n" + body;

        /// <summary>The exact text a relay signs for a relay-picked seed (a witness). target null or "" for none.</summary>
        public static string WitnessMessage(string world, string handle, string verb, string target, string seed, string at) =>
            "continuum.witness/0\n" + world + "\n" + handle + "\n" + verb + "\n" + (target ?? "") + "\n" + seed + "\n" + at;

        /// <summary>A signed envelope for one message (body: the message as JSON text). seed: your server's 32-byte Ed25519 seed. n must rise each message (per connection).</summary>
        public static Json MakeEnvelope(string place, string from, long n, string at, string body, byte[] seed) =>
            Json.Object().Set("v", "continuum.server/0").Set("place", place).Set("from", from).Set("n", n).Set("at", at).Set("body", body)
                .Set("sig", Base64Url.Encode(Ed25519.Sign(seed, Message(place, from, n, at, body))));

        /// <summary>Check one envelope against the place list ({place, servers: [{name, key}]}) and the last counter seen on that connection.
        /// First failure wins: malformed, unsigned, wrong-place, unknown-server, bad-signature, replay, bad-body.</summary>
        public static ServerCheck CheckEnvelope(Json e, Json list, long lastN = -1)
        {
            ServerCheck Fail(string why) => new ServerCheck { Ok = false, Error = why };
            var n = e?["n"];
            if (e == null || !e.IsObject || e["v"].Str() != "continuum.server/0" || !e["place"].IsString || !e["from"].IsString || !Re.Match(e["from"].Text, Name)
                || !n.IsInteger || n.Number < 0 || n.Number > 9007199254740991.0 || !e["at"].IsString || !Re.Match(e["at"].Text, Rfc3339)
                || !e["body"].IsString || Encoding.UTF8.GetByteCount(e["body"].Text) > BodyBytes) return Fail("malformed");
            if (!e["sig"].IsString || e["sig"].Text.Length == 0) return Fail("unsigned");
            if (e["place"].Text != list["place"].Str()) return Fail("wrong-place");
            var server = list["servers"].Items.FirstOrDefault(s => s["name"].IsString && s["name"].Text == e["from"].Text);
            if (server == null) return Fail("unknown-server");
            var key = Base64Url.Decode(server["key"].Str()); var sig = Base64Url.Decode(e["sig"].Text);
            if (key == null || sig == null || !Ed25519.Verify(key, Message(e["place"].Text, e["from"].Text, (long)n.Number, e["at"].Text, e["body"].Text), sig)) return Fail("bad-signature");
            if ((long)n.Number <= lastN) return Fail("replay");
            if (!Json.TryParse(e["body"].Text, out var body) || !body.IsObject || !body["t"].IsString) return Fail("bad-body");
            return new ServerCheck { Ok = true, T = body["t"].Text, Body = body };
        }

        /// <summary>A player's address in a shared place ("pip@birdpals"), or null if id or server isn't a slug.</summary>
        public static string PlayerAddress(string id, string server) => Re.Match(id, Name) && Re.Match(server, Name) ? id + "@" + server : null;
        /// <summary>The home server of an address ("pip@birdpals" -> "birdpals"), or null.</summary>
        public static string HomeServer(string address)
        {
            if (address == null) return null;
            int at = address.IndexOf('@');
            if (at < 0 || !Re.Match(address.Substring(0, at), Name) || !Re.Match(address.Substring(at + 1), Name)) return null;
            return address.Substring(at + 1);
        }
        /// <summary>apply or ignore, by your visitor rules: enter/exit/move apply; an act applies only if its verb is listed; else ignore.</summary>
        public static string VisitorAction(IList<string> rules, Json msg)
        {
            string t = msg["t"].Str();
            if (t == "enter" || t == "exit" || t == "move") return "apply";
            if (t == "act" && msg["verb"].IsString && Re.Match(msg["verb"].Text, Verb)) return rules.Contains(msg["verb"].Text) ? "apply" : "ignore";
            return "ignore";
        }
        /// <summary>Your visitor rules as you declare them in join: valid verbs only, no repeats, at most 32.</summary>
        public static List<string> VisitorRules(Json v)
        {
            var outp = new List<string>();
            foreach (var x in v.Items) if (x.IsString && Re.Match(x.Text, Verb) && !outp.Contains(x.Text)) outp.Add(x.Text);
            return outp.Take(VisitorVerbs).ToList();
        }
    }
}
