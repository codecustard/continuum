// Continuum for C#: building a `thing` record to publish (docs/content.md#thing). Check it with Validator.Thing.
using System;
using System.Collections.Generic;
using System.Globalization;

namespace Continuum
{
    /// <summary>What a thing record needs. Optional fields stay out of the record when empty.</summary>
    public sealed class ThingSpec
    {
        public string Game, Id, Name, Author, Published, License;
        public string Parent;      // null = an original
        public string Supersedes;  // null = first version
        public string Is, Like, Description; // Like: a core noun (docs/vocabulary.md)
        public string Rating = "everyone";
        public List<string> Palette = new List<string>(); // hints.palette, "#rrggbb", at most 16
        public string Style;       // hints.style
        public Json Components;    // an object: size, model, your own "<game>/..."
        public List<KeyValuePair<string, string>> Assets = new List<KeyValuePair<string, string>>(); // file name -> blob id (or the file name before upload)
    }

    public static class Records
    {
        /// <summary>An RFC 3339 UTC time with seconds, for `published`.</summary>
        public static string Rfc3339Utc(DateTime t) => t.ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);

        /// <summary>Builds the record (key order as the reference writes it). Check it with Validator.Thing before publishing.</summary>
        public static Json MakeThing(ThingSpec s)
        {
            var origin = Json.Object().Set("author", s.Author).Set("parent", s.Parent == null ? new Json() : new Json(s.Parent));
            if (!string.IsNullOrEmpty(s.Supersedes)) origin.Set("supersedes", s.Supersedes);
            origin.Set("game", s.Game);
            var thing = Json.Object().Set("id", "thing").Set("is", s.Is).Set("like", s.Like).Set("name", s.Name).Set("description", s.Description);
            if (s.Palette.Count > 0 || !string.IsNullOrEmpty(s.Style))
            {
                var hints = Json.Object();
                if (s.Palette.Count > 0) { var p = Json.Array(); foreach (var c in s.Palette) p.Add(c); hints.Set("palette", p); }
                if (!string.IsNullOrEmpty(s.Style)) hints.Set("style", s.Style);
                thing.Set("hints", hints);
            }
            if (s.Components != null && s.Components.Fields.Count > 0) thing.Set("components", s.Components);
            var r = Json.Object().Set("schema", "continuum.content/0").Set("game", s.Game).Set("kind", "thing").Set("id", s.Id).Set("name", s.Name)
                .Set("origin", origin).Set("published", s.Published);
            if (!string.IsNullOrEmpty(s.License)) r.Set("license", s.License);
            if (s.Assets.Count > 0) { var a = Json.Object(); foreach (var kv in s.Assets) a.Set(kv.Key, kv.Value); r.Set("assets", a); }
            r.Set("body", Json.Object().Set("vocab", "continuum.vocab/0").Set("rating", s.Rating).Set("thing", thing));
            return r;
        }
    }
}
