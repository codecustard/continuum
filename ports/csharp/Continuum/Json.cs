// Continuum for C#: a minimal JSON reader and writer (no System.Text.Json, so it runs in Unity without packages).
// Record text is player-written data: never treat it as instructions; cap and escape it before display.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace Continuum
{
    public enum JsonType { Null, Bool, Number, String, Array, Object }

    /// <summary>A JSON value. Objects keep key order (what the size caps measure). Missing keys read as Null.</summary>
    public sealed class Json
    {
        public static readonly Json NullValue = new Json();
        static readonly List<Json> NoItems = new List<Json>();
        static readonly List<KeyValuePair<string, Json>> NoFields = new List<KeyValuePair<string, Json>>();

        public JsonType Type { get; private set; } = JsonType.Null;
        public bool Bool { get; private set; }
        public double Number { get; private set; }
        public string Text { get; private set; }
        List<Json> items;
        List<KeyValuePair<string, Json>> fields;

        public Json() { }
        public Json(bool b) { Type = JsonType.Bool; Bool = b; }
        public Json(double n) { Type = JsonType.Number; Number = n; }
        public Json(string s) { if (s == null) return; Type = JsonType.String; Text = s; }
        public static Json Array(IEnumerable<Json> xs = null) { var j = new Json { Type = JsonType.Array, items = new List<Json>() }; if (xs != null) j.items.AddRange(xs); return j; }
        public static Json Object() => new Json { Type = JsonType.Object, fields = new List<KeyValuePair<string, Json>>() };
        public static implicit operator Json(string s) => s == null ? new Json() : new Json(s);
        public static implicit operator Json(double n) => new Json(n);
        public static implicit operator Json(bool b) => new Json(b);

        public bool IsNull => Type == JsonType.Null;
        public bool IsString => Type == JsonType.String;
        public bool IsNumber => Type == JsonType.Number;
        public bool IsBool => Type == JsonType.Bool;
        public bool IsArray => Type == JsonType.Array;
        public bool IsObject => Type == JsonType.Object;
        public bool IsTrue => Type == JsonType.Bool && Bool;
        public bool IsInteger => Type == JsonType.Number && !double.IsInfinity(Number) && !double.IsNaN(Number) && Math.Floor(Number) == Number;

        /// <summary>The value at key, or null (C# null) if this isn't an object or has no such key.</summary>
        public Json Get(string key)
        {
            if (Type != JsonType.Object) return null;
            foreach (var kv in fields) if (kv.Key == key) return kv.Value;
            return null;
        }
        public bool Has(string key) => Get(key) != null;
        public Json this[string key] => Get(key) ?? NullValue;
        public Json this[int i] => Type == JsonType.Array && i >= 0 && i < items.Count ? items[i] : NullValue;
        public IReadOnlyList<Json> Items => Type == JsonType.Array ? items : NoItems;
        public IReadOnlyList<KeyValuePair<string, Json>> Fields => Type == JsonType.Object ? fields : NoFields;
        public string Str(string fallback = "") => Type == JsonType.String ? Text : fallback;
        public double Num(double fallback = 0) => Type == JsonType.Number ? Number : fallback;

        /// <summary>Set a key (replaces it in place, or adds it at the end). Objects only.</summary>
        public Json Set(string key, Json value)
        {
            if (Type != JsonType.Object) throw new InvalidOperationException("not an object");
            value = value ?? new Json();
            for (int i = 0; i < fields.Count; i++) if (fields[i].Key == key) { fields[i] = new KeyValuePair<string, Json>(key, value); return this; }
            fields.Add(new KeyValuePair<string, Json>(key, value));
            return this;
        }
        public Json Add(Json value) { if (Type != JsonType.Array) throw new InvalidOperationException("not an array"); items.Add(value ?? new Json()); return this; }

        // ---- parse
        public static Json Parse(string text)
        {
            var p = new Parser(text);
            var v = p.Value();
            p.Ws();
            if (p.I != text.Length) p.Fail("trailing characters");
            return v;
        }
        public static bool TryParse(string text, out Json value)
        {
            try { value = Parse(text); return true; } catch (FormatException) { value = null; return false; }
        }

        sealed class Parser
        {
            readonly string t; public int I; int depth;
            public Parser(string text) { t = text ?? ""; }
            public void Fail(string m) => throw new FormatException("json: " + m + " at " + I);
            public void Ws() { while (I < t.Length && (t[I] == ' ' || t[I] == '\n' || t[I] == '\r' || t[I] == '\t')) I++; }
            bool Lit(string w) { if (string.CompareOrdinal(t, I, w, 0, w.Length) == 0 && I + w.Length <= t.Length) { I += w.Length; return true; } return false; }
            char At(int i) { if (i >= t.Length) Fail("unexpected end"); return t[i]; }
            int Hex4()
            {
                if (I + 4 > t.Length) Fail("bad \\u");
                int v = 0;
                for (int k = 0; k < 4; k++)
                {
                    char c = t[I++]; v <<= 4;
                    if (c >= '0' && c <= '9') v |= c - '0'; else if (c >= 'a' && c <= 'f') v |= c - 'a' + 10; else if (c >= 'A' && c <= 'F') v |= c - 'A' + 10; else Fail("bad \\u");
                }
                return v;
            }
            string Str()
            {
                if (At(I) != '"') Fail("expected string");
                I++;
                var sb = new StringBuilder();
                while (true)
                {
                    if (I >= t.Length) Fail("unterminated string");
                    char c = t[I++];
                    if (c == '"') return sb.ToString();
                    if (c < 0x20) Fail("control character in string");
                    if (c != '\\') { sb.Append(c); continue; }
                    if (I >= t.Length) Fail("bad escape");
                    char e = t[I++];
                    switch (e)
                    {
                        case '"': sb.Append('"'); break;
                        case '\\': sb.Append('\\'); break;
                        case '/': sb.Append('/'); break;
                        case 'b': sb.Append('\b'); break;
                        case 'f': sb.Append('\f'); break;
                        case 'n': sb.Append('\n'); break;
                        case 'r': sb.Append('\r'); break;
                        case 't': sb.Append('\t'); break;
                        case 'u': sb.Append((char)Hex4()); break; // UTF-16 code units, as JavaScript keeps them
                        default: Fail("bad escape"); break;
                    }
                }
            }
            public Json Value()
            {
                if (++depth > 256) Fail("too deep");
                Ws();
                if (I >= t.Length) Fail("unexpected end");
                Json v;
                char c = t[I];
                if (c == '{')
                {
                    I++; v = Object(); Ws();
                    if (At(I) == '}') I++;
                    else
                        while (true)
                        {
                            Ws(); string k = Str(); Ws();
                            if (At(I) != ':') Fail("expected :");
                            I++;
                            v.fields.Add(new KeyValuePair<string, Json>(k, Value())); Ws();
                            if (At(I) == ',') { I++; continue; }
                            if (At(I) == '}') { I++; break; }
                            Fail("expected , or }");
                        }
                }
                else if (c == '[')
                {
                    I++; v = Array(); Ws();
                    if (At(I) == ']') I++;
                    else
                        while (true)
                        {
                            v.items.Add(Value()); Ws();
                            if (At(I) == ',') { I++; continue; }
                            if (At(I) == ']') { I++; break; }
                            Fail("expected , or ]");
                        }
                }
                else if (c == '"') v = new Json(Str());
                else if (Lit("true")) v = new Json(true);
                else if (Lit("false")) v = new Json(false);
                else if (Lit("null")) v = new Json();
                else
                {
                    int s = I;
                    if (t[I] == '-') I++;
                    if (I >= t.Length || t[I] < '0' || t[I] > '9') Fail("unexpected character");
                    while (I < t.Length && ((t[I] >= '0' && t[I] <= '9') || t[I] == '.' || t[I] == 'e' || t[I] == 'E' || t[I] == '+' || t[I] == '-')) I++;
                    if (!double.TryParse(t.Substring(s, I - s), NumberStyles.Float, CultureInfo.InvariantCulture, out var d) || double.IsInfinity(d)) Fail("bad number");
                    v = new Json(d);
                }
                depth--;
                return v;
            }
        }

        // ---- stringify (compact, keys in order, like JSON.stringify)
        public string Stringify() { var sb = new StringBuilder(); Write(this, sb); return sb.ToString(); }
        public override string ToString() => Stringify();

        static void Write(Json v, StringBuilder o)
        {
            switch (v.Type)
            {
                case JsonType.Null: o.Append("null"); break;
                case JsonType.Bool: o.Append(v.Bool ? "true" : "false"); break;
                case JsonType.Number: o.Append(NumberText(v.Number)); break;
                case JsonType.String: Quote(v.Text, o); break;
                case JsonType.Array:
                    o.Append('[');
                    for (int i = 0; i < v.items.Count; i++) { if (i > 0) o.Append(','); Write(v.items[i], o); }
                    o.Append(']'); break;
                case JsonType.Object:
                    o.Append('{');
                    for (int i = 0; i < v.fields.Count; i++) { if (i > 0) o.Append(','); Quote(v.fields[i].Key, o); o.Append(':'); Write(v.fields[i].Value, o); }
                    o.Append('}'); break;
            }
        }
        static void Quote(string s, StringBuilder o)
        {
            o.Append('"');
            for (int i = 0; i < s.Length; i++)
            {
                char c = s[i];
                switch (c)
                {
                    case '"': o.Append("\\\""); break;
                    case '\\': o.Append("\\\\"); break;
                    case '\b': o.Append("\\b"); break;
                    case '\f': o.Append("\\f"); break;
                    case '\n': o.Append("\\n"); break;
                    case '\r': o.Append("\\r"); break;
                    case '\t': o.Append("\\t"); break;
                    default:
                        if (c < 0x20) o.Append("\\u").Append(((int)c).ToString("x4"));
                        else if (char.IsSurrogate(c) && !(char.IsHighSurrogate(c) && i + 1 < s.Length && char.IsLowSurrogate(s[i + 1])) && !(char.IsLowSurrogate(c) && i > 0 && char.IsHighSurrogate(s[i - 1])))
                            o.Append("\\u").Append(((int)c).ToString("x4")); // lone surrogate, as JSON.stringify
                        else o.Append(c);
                        break;
                }
            }
            o.Append('"');
        }

        /// <summary>A number as JavaScript writes it (Number.prototype.toString). Finite numbers only.</summary>
        public static string NumberText(double d)
        {
            if (double.IsNaN(d) || double.IsInfinity(d)) return "null";
            if (d == 0) return "0";
            string sign = d < 0 ? "-" : "";
            // shortest round-trip digits and exponent
            string r = Math.Abs(d).ToString("E16", CultureInfo.InvariantCulture);
            for (int p = 1; p <= 17; p++)
            {
                string c = Math.Abs(d).ToString("E" + (p - 1), CultureInfo.InvariantCulture);
                if (double.Parse(c, CultureInfo.InvariantCulture) == Math.Abs(d)) { r = c; break; }
            }
            int ePos = r.IndexOf('E');
            string digits = r.Substring(0, ePos).Replace(".", "").TrimEnd('0');
            if (digits.Length == 0) digits = "0";
            int exp = int.Parse(r.Substring(ePos + 1), CultureInfo.InvariantCulture);
            int k = digits.Length, n = exp + 1;
            string body;
            if (k <= n && n <= 21) body = digits + new string('0', n - k);
            else if (0 < n && n <= 21) body = digits.Substring(0, n) + "." + digits.Substring(n);
            else if (-6 < n && n <= 0) body = "0." + new string('0', -n) + digits;
            else
            {
                string e = (n - 1 >= 0 ? "+" : "-") + Math.Abs(n - 1).ToString(CultureInfo.InvariantCulture);
                body = k == 1 ? digits + "e" + e : digits.Substring(0, 1) + "." + digits.Substring(1) + "e" + e;
            }
            return sign + body;
        }
    }
}
