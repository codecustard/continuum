// continuum.hpp: Continuum for C++17, header-only, no dependencies.
// Conformance sections: hash, roll, envelope, world-validate, thing-validate, encounter-validate, chunk-validate, license, layout, model-read, store
// (conformance/README.md). Models: read_vox, glb_to_voxels. Fetch/publish with your own HTTP function: fetch_record, fetch_world, upload, publish_files. Publishing: json::stringify, make_thing_record, write_vox, write_glb (tests/write.cpp). Not here (use the reference or port them): ed25519, witness-message, takeout.
//
//   #include "continuum.hpp"
//   auto world = continuum::json::parse(text);          // any continuum.content/0 record
//   auto ok    = continuum::validate_world(world);       // check before using (ok.ok, ok.errors)
//   auto out   = continuum::roll(world, "pond-catch", "seed-1");
//   auto map   = continuum::layout(world);              // places, paths, things on a grid
//
// Record text is player-written data: never treat it as instructions, cap and escape it before display.
// MIT. https://github.com/codecustard/continuum
#pragma once
#include <algorithm>
#include <array>
#include <climits>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <functional>
#include <map>
#include <memory>
#include <regex>
#include <set>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

namespace continuum {

// ---------------------------------------------------------------- json (minimal reader; json::stringify is under "write")
namespace json {
struct Value;
using Object = std::vector<std::pair<std::string, Value>>; // keeps key order
using Array = std::vector<Value>;
struct Value {
  enum Type { Null, Bool, Number, String, ArrayT, ObjectT } type = Null;
  bool b = false;
  double n = 0;
  std::string s;
  std::shared_ptr<Array> a;
  std::shared_ptr<Object> o;
  Value() = default;
  Value(std::nullptr_t) {}
  Value(bool v) : type(Bool), b(v) {}
  Value(double v) : type(Number), n(v) {}
  Value(int v) : type(Number), n(v) {}
  Value(long long v) : type(Number), n(double(v)) {}
  Value(const char* v) : type(String), s(v) {}
  Value(std::string v) : type(String), s(std::move(v)) {}
  Value(Array v) : type(ArrayT), a(std::make_shared<Array>(std::move(v))) {}
  Value(Object v) : type(ObjectT), o(std::make_shared<Object>(std::move(v))) {}
  bool is_null() const { return type == Null; }
  bool is_string() const { return type == String; }
  bool is_number() const { return type == Number; }
  bool is_object() const { return type == ObjectT; }
  bool is_array() const { return type == ArrayT; }
  const Value* get(const std::string& k) const {
    if (type != ObjectT) return nullptr;
    for (auto& kv : *o) if (kv.first == k) return &kv.second;
    return nullptr;
  }
  const Value& operator[](const std::string& k) const { static const Value none; auto p = get(k); return p ? *p : none; }
  const Array& items() const { static const Array none; return type == ArrayT ? *a : none; }
  const Object& fields() const { static const Object none; return type == ObjectT ? *o : none; }
  std::string str(const std::string& d = "") const { return type == String ? s : d; }
  double num(double d = 0) const { return type == Number ? n : d; }
};

namespace detail {
struct Parser {
  const std::string& t; size_t i = 0; int depth = 0;
  explicit Parser(const std::string& text) : t(text) {}
  [[noreturn]] void fail(const char* m) { throw std::runtime_error(std::string("json: ") + m + " at " + std::to_string(i)); }
  void ws() { while (i < t.size() && (t[i] == ' ' || t[i] == '\n' || t[i] == '\r' || t[i] == '\t')) i++; }
  bool lit(const char* w) { size_t n = std::char_traits<char>::length(w); if (t.compare(i, n, w) == 0) { i += n; return true; } return false; }
  static void utf8(std::string& out, uint32_t c) {
    if (c < 0x80) out += char(c);
    else if (c < 0x800) { out += char(0xC0 | (c >> 6)); out += char(0x80 | (c & 0x3F)); }
    else if (c < 0x10000) { out += char(0xE0 | (c >> 12)); out += char(0x80 | ((c >> 6) & 0x3F)); out += char(0x80 | (c & 0x3F)); }
    else { out += char(0xF0 | (c >> 18)); out += char(0x80 | ((c >> 12) & 0x3F)); out += char(0x80 | ((c >> 6) & 0x3F)); out += char(0x80 | (c & 0x3F)); }
  }
  uint32_t hex4() {
    if (i + 4 > t.size()) fail("bad \\u");
    uint32_t v = 0;
    for (int k = 0; k < 4; k++) { char c = t[i++]; v <<= 4;
      if (c >= '0' && c <= '9') v |= c - '0'; else if (c >= 'a' && c <= 'f') v |= c - 'a' + 10; else if (c >= 'A' && c <= 'F') v |= c - 'A' + 10; else fail("bad \\u"); }
    return v;
  }
  std::string string() {
    if (t[i] != '"') fail("expected string");
    i++; std::string out;
    while (true) {
      if (i >= t.size()) fail("unterminated string");
      char c = t[i++];
      if (c == '"') return out;
      if (static_cast<unsigned char>(c) < 0x20) fail("control character in string");
      if (c != '\\') { out += c; continue; }
      if (i >= t.size()) fail("bad escape");
      char e = t[i++];
      switch (e) {
        case '"': out += '"'; break; case '\\': out += '\\'; break; case '/': out += '/'; break;
        case 'b': out += '\b'; break; case 'f': out += '\f'; break; case 'n': out += '\n'; break;
        case 'r': out += '\r'; break; case 't': out += '\t'; break;
        case 'u': { uint32_t c1 = hex4();
          if (c1 >= 0xD800 && c1 < 0xDC00 && t.compare(i, 2, "\\u") == 0) { i += 2; uint32_t c2 = hex4();
            if (c2 >= 0xDC00 && c2 < 0xE000) c1 = 0x10000 + ((c1 - 0xD800) << 10) + (c2 - 0xDC00); else { utf8(out, 0xFFFD); c1 = c2; } }
          if (c1 >= 0xD800 && c1 < 0xE000) c1 = 0xFFFD;
          utf8(out, c1); break; }
        default: fail("bad escape");
      }
    }
  }
  Value value() {
    if (++depth > 256) fail("too deep");
    ws();
    if (i >= t.size()) fail("unexpected end");
    Value v;
    char c = t[i];
    if (c == '{') {
      i++; Object o; ws();
      if (t[i] == '}') { i++; v = Value(std::move(o)); }
      else { while (true) { ws(); std::string k = string(); ws(); if (t[i++] != ':') fail("expected :"); o.emplace_back(std::move(k), value()); ws();
          if (t[i] == ',') { i++; continue; } if (t[i] == '}') { i++; break; } fail("expected , or }"); }
        v = Value(std::move(o)); }
    } else if (c == '[') {
      i++; Array a; ws();
      if (t[i] == ']') { i++; v = Value(std::move(a)); }
      else { while (true) { a.push_back(value()); ws(); if (t[i] == ',') { i++; continue; } if (t[i] == ']') { i++; break; } fail("expected , or ]"); }
        v = Value(std::move(a)); }
    } else if (c == '"') v = Value(string());
    else if (lit("true")) v = Value(true);
    else if (lit("false")) v = Value(false);
    else if (lit("null")) v = Value();
    else {
      size_t s = i;
      if (t[i] == '-') i++;
      while (i < t.size() && (isdigit(static_cast<unsigned char>(t[i])) || t[i] == '.' || t[i] == 'e' || t[i] == 'E' || t[i] == '+' || t[i] == '-')) i++;
      if (s == i) fail("unexpected character");
      v = Value(std::stod(t.substr(s, i - s)));
    }
    depth--;
    return v;
  }
};
} // namespace detail

inline Value parse(const std::string& text) {
  detail::Parser p(text);
  Value v = p.value();
  p.ws();
  if (p.i != text.size()) p.fail("trailing characters");
  return v;
}
} // namespace json

// ---------------------------------------------------------------- hash (continuum.roll/0 uses FNV-1a 32)
/** 32-bit FNV-1a over the bytes of s (s is UTF-8). */
inline uint32_t fnv1a32(const std::string& s) {
  uint32_t h = 0x811c9dc5u;
  for (unsigned char c : s) { h ^= c; h *= 0x01000193u; }
  return h;
}

// ---------------------------------------------------------------- roll (docs/roll.md)
struct Outcome {
  std::string world, table, seed;
  int entry = -1;
  bool nothing = false;
  const json::Value* thing = nullptr; // points into the world you passed; keep it alive
  std::string variant;                // empty if none
  bool has_size = false;
  long long size = 0;
  std::string unit;
  std::string description;
};

/** "<game>/world:<id>": the name rolls and links use for a world. */
inline std::string world_ref(const json::Value& w) { return w["game"].str() + "/world:" + w["id"].str(); }

inline Outcome roll_table(const std::string& world, const std::string& table_id, const json::Value& table, const std::string& seed) {
  const std::string key = world + "|" + table_id + "|" + seed;
  auto h = [&](int i) { return fnv1a32(key + "#" + std::to_string(i)); };
  const auto& entries = table["entries"].items();
  if (entries.empty()) throw std::runtime_error("table has no entries");
  uint64_t total = 0;
  for (auto& e : entries) total += uint64_t(e["weight"].num());
  if (total == 0) throw std::runtime_error("table weights sum to 0");
  uint64_t r = h(0) % total;
  size_t idx = 0;
  for (; idx < entries.size(); idx++) { uint64_t w = uint64_t(entries[idx]["weight"].num()); if (r < w) break; r -= w; }
  const auto& e = entries[idx];
  Outcome o;
  o.world = world; o.table = table_id; o.seed = seed; o.entry = int(idx);
  o.nothing = e["nothing"].type == json::Value::Bool && e["nothing"].b;
  o.description = e["description"].str();
  if (e["thing"].is_object()) o.thing = e.get("thing");
  if (auto sz = e.get("size"); sz && sz->is_object()) {
    long long mn = (long long)(*sz)["min"].num(), mx = (long long)(*sz)["max"].num();
    o.has_size = true; o.unit = (*sz)["unit"].str();
    o.size = mn + (long long)(h(1) % uint64_t(mx - mn + 1));
  }
  const auto& vars = e["variants"].items();
  if (!vars.empty()) o.variant = vars[h(2) % vars.size()].str();
  return o;
}

/** Roll a table in a world record. Throws if the table doesn't exist. */
inline Outcome roll(const json::Value& world, const std::string& table_id, const std::string& seed) {
  auto t = world["body"]["tables"].get(table_id);
  if (!t) throw std::runtime_error("no table \"" + table_id + "\" in " + world_ref(world));
  return roll_table(world_ref(world), table_id, *t, seed);
}

// ---------------------------------------------------------------- license (docs/content.md#license)
inline bool is_license(const json::Value& v) {
  if (!v.is_string()) return false;
  const std::string& s = v.s;
  auto ok = [](char c, const char* extra) { return std::isalnum(static_cast<unsigned char>(c)) || std::string(extra).find(c) != std::string::npos; };
  const std::string ref = "LicenseRef-";
  if (s.compare(0, ref.size(), ref) == 0) {
    size_t n = s.size() - ref.size();
    if (n < 1 || n > 64) return false;
    for (size_t i = ref.size(); i < s.size(); i++) if (!ok(s[i], ".-")) return false;
    return true;
  }
  if (s.empty() || s.size() > 64 || !std::isalnum(static_cast<unsigned char>(s[0]))) return false;
  for (char c : s) if (!ok(c, ".+-")) return false;
  return true;
}
/** free | credit | share-alike | ask (no license, unknown or malformed: ask the author). */
inline std::string reuse_of(const json::Value& v) {
  if (!is_license(v)) return "ask";
  static const std::set<std::string> FREE{"CC0-1.0", "Unlicense", "0BSD"};
  static const std::set<std::string> CREDIT{"CC-BY-4.0", "CC-BY-3.0", "MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "Zlib"};
  static const std::set<std::string> SA{"CC-BY-SA-4.0", "CC-BY-SA-3.0"};
  if (FREE.count(v.s)) return "free";
  if (CREDIT.count(v.s)) return "credit";
  if (SA.count(v.s)) return "share-alike";
  return "ask";
}

// ---------------------------------------------------------------- validate (docs/content.md#envelope, docs/world.md)
// Mirrors packages/world/src/validate.ts. Lengths count UTF-16 code units, like JavaScript.
struct Issue { std::string path, message; };
struct Validation { bool ok = true; std::vector<Issue> errors, warnings; };

namespace detail {
struct Limits { static constexpr size_t bytes = 512 * 1024, slug = 64, id = 128, author = 128, ref = 256, hint_text = 200, palette = 16, assets = 64, asset_name = 128, places = 256, things_per_place = 256, exits_per_place = 32, doors = 64,
  entries_per_table = 64, description = 2000, name = 120, components = 32, component_bytes = 4096; };
inline const std::regex& re(const char* p) { static std::map<std::string, std::regex> cache; auto it = cache.find(p); if (it == cache.end()) it = cache.emplace(p, std::regex(p)).first; return it->second; }
inline bool match(const std::string& s, const char* p) { return std::regex_match(s, re(p)); }
const char* const SLUG = "[a-z0-9][a-z0-9-]{0,63}";
const char* const EXIT_TO = "([a-z0-9][a-z0-9-]{0,63}:)?[a-z0-9][a-z0-9-]{0,63}";
const char* const TAKEOUT_FROM = "(table|thing):([a-z0-9][a-z0-9-]{0,63})";
const char* const WORLD_REF = "([a-z0-9][a-z0-9-]{0,63}/world:[a-z0-9][a-z0-9-]{0,127}|walrus:[A-Za-z0-9_-]{43}|sui:0x[0-9a-fA-F]{1,64})";
const char* const WORD = "([a-z0-9][a-z0-9-]{0,63}/)?[a-z0-9][a-z0-9-]{0,63}";
const char* const VOCAB = "continuum\\.vocab/[0-9]+";
const char* const HEX = "#[0-9a-fA-F]{6}";
const char* const MODEL_REF = "(walrus:[A-Za-z0-9_-]{43}|https://[^\\s]{1,1024})";
const char* const ASSET_NAME = "[A-Za-z0-9._/-]{1,128}";
const char* const ASSET_REF = "((walrus:)?[A-Za-z0-9_-]{43}|https://[^\\s]{1,1024}|[A-Za-z0-9._/-]{1,128})"; // last: a local file name before upload
const char* const DATE = "[0-9]{4}-[0-9]{2}-[0-9]{2}[Tt][0-9]{2}:[0-9]{2}:[0-9]{2}(\\.[0-9]+)?([Zz]|[+-][0-9]{2}:[0-9]{2})"; // RFC 3339 date-time

inline size_t len16(const std::string& s) { // UTF-16 code units, like String.length
  size_t n = 0;
  for (size_t i = 0; i < s.size(); i++) { unsigned char c = s[i]; if ((c & 0xC0) == 0x80) continue; n += (c >= 0xF0) ? 2 : 1; }
  return n;
}
inline bool is_int(const json::Value& v) { return v.is_number() && std::isfinite(v.n) && std::floor(v.n) == v.n; }
inline std::string num_text(double d) { // like JSON.stringify for finite numbers
  if (std::floor(d) == d && std::fabs(d) < 1e21) { char b[32]; std::snprintf(b, sizeof b, "%.0f", d); return b; }
  char b[40];
  for (int p = 1; p <= 17; p++) { std::snprintf(b, sizeof b, "%.*g", p, d); if (std::stod(b) == d) break; }
  return b;
}
inline void write(const json::Value& v, std::string& out) {
  switch (v.type) {
    case json::Value::Null: out += "null"; break;
    case json::Value::Bool: out += v.b ? "true" : "false"; break;
    case json::Value::Number: out += num_text(v.n); break;
    case json::Value::String: { out += '"'; for (char c : v.s) { unsigned char u = c;
        if (c == '"' || c == '\\') { out += '\\'; out += c; } else if (u < 0x20) { char b[8]; std::snprintf(b, sizeof b, "\\u%04x", u); out += b; } else out += c; }
      out += '"'; break; }
    case json::Value::ArrayT: { out += '['; bool f = true; for (auto& x : v.items()) { if (!f) out += ','; f = false; write(x, out); } out += ']'; break; }
    case json::Value::ObjectT: { out += '{'; bool f = true; for (auto& kv : v.fields()) { if (!f) out += ','; f = false; write(json::Value(kv.first), out); out += ':'; write(kv.second, out); } out += '}'; break; }
  }
}
enum class Word { Core, Extension, UnknownCore, Malformed };
inline Word word_kind(const json::Value* v, const std::set<std::string>& core) {
  if (!v || !v->is_string() || !match(v->s, WORD)) return Word::Malformed;
  if (v->s.find('/') != std::string::npos) return Word::Extension;
  return core.count(v->s) ? Word::Core : Word::UnknownCore;
}
inline const std::set<std::string>& nouns() { static const std::set<std::string> s{"place", "exit", "door", "ground", "water", "path", "structure", "plant", "rock", "item", "creature", "npc", "container", "seat", "light", "sign"}; return s; }
inline const std::set<std::string>& verbs() { static const std::set<std::string> s{"go", "look", "talk", "say", "give", "take", "drop", "use", "open", "sit", "fish", "fight", "trade", "wave", "enter"}; return s; }
inline const std::set<std::string>& shared_components() { static const std::set<std::string> s{"size", "holdable", "owner", "model", "picture"}; return s; }

struct V {
  Validation r; bool newer_vocab = false; bool has_assets = false; std::set<std::string> assets;
  void err(const std::string& p, const std::string& m) { r.errors.push_back({p, m}); r.ok = false; }
  void warn(const std::string& p, const std::string& m) { r.warnings.push_back({p, m}); }
  // a string field: returns pointer to the value if it is a non-empty string, else nullptr
  const std::string* str(const json::Value& o, const std::string& key, const std::string& path, bool required = false, size_t max = 0, const char* pat = nullptr) {
    auto v = o.get(key);
    if (!v) { if (required) err(path + "." + key, "required"); return nullptr; }
    if (!v->is_string() || v->s.empty()) { err(path + "." + key, "must be a non-empty string"); return nullptr; }
    if (max && len16(v->s) > max) err(path + "." + key, "longer than " + std::to_string(max) + " characters");
    if (pat && !match(v->s, pat)) err(path + "." + key, "doesn't match the allowed pattern");
    return &v->s;
  }
  void description(const json::Value& o, const std::string& path) { str(o, "description", path, true, Limits::description); }
  void pos(const json::Value* v, const std::string& path) {
    if (!v) return;
    if (!v->is_object()) { err(path, "must be an object {x, y}"); return; }
    for (const char* k : {"x", "y", "z"}) {
      auto n = v->get(k);
      if (std::string(k) == "z" && !n) continue;
      if (!n || !n->is_number() || !std::isfinite(n->n) || n->n < 0 || n->n > 1) err(path + "." + k, "must be a number from 0 to 1");
    }
  }
  void hints(const json::Value* v, const std::string& path) {
    if (!v) return;
    if (!v->is_object()) { err(path, "must be an object"); return; }
    if (auto pal = v->get("palette")) {
      if (!pal->is_array() || pal->items().size() > Limits::palette) err(path + ".palette", "must be a list of up to 16 colors");
      else for (size_t i = 0; i < pal->items().size(); i++) { auto& c = pal->items()[i]; if (!c.is_string() || !match(c.s, HEX)) err(path + ".palette[" + std::to_string(i) + "]", "must be #rrggbb"); }
    }
    for (const char* k : {"mood", "style"}) if (v->get(k)) str(*v, k, path, false, Limits::hint_text);
    if (auto refs = v->get("refs")) {
      bool bad = !refs->is_array(); for (auto& x : refs->items()) if (!x.is_string()) bad = true;
      if (bad) err(path + ".refs", "must be a list of strings");
    }
  }
  Word word(const json::Value* v, const std::string& path, bool noun) {
    Word k = word_kind(v, noun ? nouns() : verbs());
    if (k == Word::Malformed) err(path, "must be a word: \"core\" or \"namespace/word\" (a-z0-9-)");
    else if (k == Word::UnknownCore) warn(path, "not a core word in this vocabulary version (treated as unknown, not an error)");
    return k;
  }
  void model(const json::Value& d, const std::string& p) {
    if (!d.get("glb") && !d.get("vox")) { err(p, "model needs glb or vox (or both)"); return; }
    for (const char* f : {"glb", "vox"}) {
      auto v = d.get(f); if (!v) continue;
      if (!v->is_string() || v->s.empty() || len16(v->s) > 1024) { err(p + "." + f, "must be an asset name or a walrus:/https: reference"); continue; }
      if (!match(v->s, MODEL_REF) && has_assets && !assets.count(v->s)) err(p + "." + f, "\"" + v->s + "\" is not in the record's assets");
    }
    if (d.get("vox")) { auto c = d.get("cell_m"); if (!(c && c->is_number() && c->n > 0 && c->n <= 10)) err(p + ".cell_m", "required with vox: the size of one voxel in metres (0 < cell_m <= 10)"); }
    if (auto up = d.get("up")) if (!up->is_string() || (up->s != "y" && up->s != "z")) err(p + ".up", "must be \"y\" or \"z\"");
  }
  // picture (draft 0009): a 2D image with alt text.
  void picture(const json::Value& d, const std::string& p) {
    auto v = d.get("image");
    if (!v || !v->is_string() || v->s.empty() || len16(v->s) > 1024) err(p + ".image", "required: an asset name or a walrus:/https: reference (.png, .jpg or .webp)");
    else if (!match(v->s, MODEL_REF) && has_assets && !assets.count(v->s)) err(p + ".image", "\"" + v->s + "\" is not in the record's assets");
    auto a = d.get("alt");
    bool blank = true; if (a && a->is_string()) for (char ch : a->s) if (!isspace((unsigned char)ch)) { blank = false; break; }
    if (!a || !a->is_string() || blank || len16(a->s) > 240) err(p + ".alt", "required: what the picture shows, in words (1 to 240 characters)");
  }
  void components(const json::Value* v, const std::string& path) {
    if (!v) return;
    if (!v->is_object()) { err(path, "must be an object of component name -> data"); return; }
    if (v->fields().size() > Limits::components) err(path, "more than " + std::to_string(Limits::components) + " components");
    for (auto& kv : v->fields()) {
      std::string p = path + "[\"" + kv.first + "\"]";
      json::Value name(kv.first);
      Word k = word_kind(&name, shared_components());
      if (k == Word::Malformed) { err(p, "component name must be \"shared\" or \"namespace/name\" (a-z0-9-)"); continue; }
      if (k == Word::UnknownCore) { if (newer_vocab) warn(p, "not a shared component in continuum.vocab/0"); else err(p, "not a shared component; a game's own components must be namespaced"); continue; }
      auto& d = kv.second;
      if (!d.is_object()) { err(p, "must be an object (plain data)"); continue; }
      std::string out; write(d, out);
      if (out.size() > Limits::component_bytes) err(p, "component data is " + std::to_string(out.size()) + " bytes, cap is " + std::to_string(Limits::component_bytes));
      if (k == Word::Core) {
        if (kv.first == "size") { auto val = d.get("value"); auto u = d.get("unit");
          if (!val || !val->is_number() || !std::isfinite(val->n) || !u || !u->is_string() || u->s.empty()) err(p, "size must be {value: number, unit: string}"); }
        if (kv.first == "owner") { auto h = d.get("handle"); if (!h || !h->is_string() || h->s.empty() || len16(h->s) > 128) err(p, "owner must be {handle: string}"); }
        if (kv.first == "model") model(d, p);
        if (kv.first == "picture") picture(d, p);
      }
    }
  }
  void is_like(const json::Value& t, const std::string& path) {
    Word is = Word::Malformed;
    if (!t.get("is")) err(path + ".is", "required"); else is = word(t.get("is"), path + ".is", true);
    if (auto like = t.get("like")) {
      Word lk = word(like, path + ".like", true);
      if (lk == Word::Extension || (lk == Word::UnknownCore && !newer_vocab)) err(path + ".like", "must be a core noun (it is the fallback for engines that don't know \"is\")");
    } else if (is == Word::Extension || is == Word::UnknownCore) err(path + ".like", "required when \"is\" is not a core noun");
  }
  void thing_base(const json::Value& t, const std::string& path) {
    if (!t.is_object()) { err(path, "must be an object"); return; }
    is_like(t, path);
    str(t, "name", path, false, Limits::name);
    description(t, path);
    if (auto vb = t.get("verbs")) {
      if (!vb->is_array()) err(path + ".verbs", "must be a list");
      else for (size_t i = 0; i < vb->items().size(); i++) word(&vb->items()[i], path + ".verbs[" + std::to_string(i) + "]", false);
    }
    hints(t.get("hints"), path + ".hints");
    components(t.get("components"), path + ".components");
  }
  void envelope(const json::Value& r, const std::string& kind) {
    if (r["schema"].str() != "continuum.content/0") err("$.schema", "must be \"continuum.content/0\"");
    str(r, "game", "$", true, 0, SLUG);
    if (r["kind"].str("\x01") != kind) err("$.kind", "must be \"" + kind + "\"");
    str(r, "id", "$", true, Limits::id);
    str(r, "name", "$", true, Limits::name);
    auto pub = str(r, "published", "$", true);
    if (auto lic = r.get("license")) if (!is_license(*lic)) err("$.license", "must be an SPDX license id or LicenseRef-<name>");
    if (pub && !match(*pub, DATE)) err("$.published", "must be an RFC 3339 date-time");
    auto o = r.get("origin");
    if (!o || !o->is_object()) err("$.origin", "required object {author, parent, game}");
    else {
      str(*o, "author", "$.origin", true, Limits::author);
      auto par = o->get("parent");
      if (!par) err("$.origin.parent", "required (string or null)");
      else if (!par->is_null() && !par->is_string()) err("$.origin.parent", "must be a string or null");
      else if (par->is_string() && (par->s.empty() || len16(par->s) > Limits::ref)) err("$.origin.parent", "must be a reference of 1 to 256 characters");
      str(*o, "game", "$.origin", true, 0, SLUG);
      if (auto sup = o->get("supersedes")) {
        if (!sup->is_string() || sup->s.empty()) err("$.origin.supersedes", "must be a reference string (the version this one replaces)");
        else if (len16(sup->s) > Limits::ref) err("$.origin.supersedes", "too long (max 256)");
      }
    }
    if (auto a = r.get("assets")) {
      bool bad = !a->is_object(); for (auto& kv : a->fields()) if (!kv.second.is_string()) bad = true;
      if (bad) err("$.assets", "must be an object of file name -> blob id or URL");
      else {
        has_assets = true;
        if (a->fields().size() > Limits::assets) err("$.assets", "more than 64 files");
        for (auto& kv : a->fields()) {
          assets.insert(kv.first);
          if (!match(kv.first, ASSET_NAME) || kv.first.find("..") != std::string::npos) err("$.assets[\"" + kv.first.substr(0, 40) + "\"]", "file name must be 1 to 128 characters of A-Za-z0-9._/- (no \"..\")");
          else if (!match(kv.second.s, ASSET_REF) || kv.second.s.find("..") != std::string::npos) err("$.assets[\"" + kv.first + "\"]", "must be a Walrus blob id or an https:// URL");
        }
      }
    }
  }
  void vocab(const json::Value& b) {
    auto v = b.get("vocab");
    if (!v || !v->is_string() || !match(v->s, VOCAB)) err("$.body.vocab", "must be like \"continuum.vocab/0\"");
    else if (v->s != "continuum.vocab/0") { newer_vocab = true; warn("$.body.vocab", "written against a newer vocabulary; newer words are unknown words"); }
  }
  void rating(const json::Value& b) { auto r = b["rating"].str(); if (r != "everyone" && r != "teen" && r != "mature") err("$.body.rating", "must be everyone, teen or mature"); }
};
} // namespace detail

/** Check only the envelope of any record (any kind). docs/content.md#envelope */
inline Validation validate_envelope(const json::Value& r) {
  detail::V c;
  if (!r.is_object()) { c.err("$", "must be an object"); return c.r; }
  auto k = r.get("kind");
  if (!k || !k->is_string() || !detail::match(k->s, detail::SLUG)) c.err("$.kind", "required: a-z0-9-");
  c.envelope(r, r["kind"].str("\x01"));
  if (!r.get("body")) c.err("$.body", "required");
  return c.r;
}

/** A record of kind "thing". docs/content.md#thing */
inline Validation validate_thing_record(const json::Value& r) {
  detail::V c;
  if (!r.is_object()) { c.err("$", "must be an object"); return c.r; }
  c.envelope(r, "thing");
  auto& b = r["body"];
  if (!b.is_object()) { c.err("$.body", "required object"); return c.r; }
  c.vocab(b); c.rating(b);
  auto t = b.get("thing");
  if (!t || !t->is_object()) c.err("$.body.thing", "required object (a thing, as in a world)");
  else {
    c.thing_base(*t, "$.body.thing");
    for (const char* k : {"at", "table", "count"}) if (t->get(k)) c.err(std::string("$.body.thing.") + k, "not allowed on a thing record (it has no place)");
  }
  return c.r;
}

/** Encounter caps (draft 0007; separate from the caps section while it's a draft). */
struct EncounterLimits { static constexpr size_t waves = 64, creatures_per_wave = 32; };
/** A record of kind "encounter" (draft 0007): waves of creatures in order. A reader's minimum: spawn each wave's
 *  creatures (`like`, `count`, default 1) in order; `boss: true` marks the ones to beat. docs/content.md#encounter */
inline Validation validate_encounter_record(const json::Value& r) {
  detail::V c;
  if (!r.is_object()) { c.err("$", "must be an object"); return c.r; }
  c.envelope(r, "encounter");
  auto& b = r["body"];
  if (!b.is_object()) { c.err("$.body", "required object"); return c.r; }
  c.vocab(b); c.rating(b);
  c.description(b, "$.body");
  c.components(b.get("components"), "$.body.components");
  auto waves = b.get("waves");
  if (!waves || !waves->is_array() || waves->items().empty()) { c.err("$.body.waves", "required: a list of at least one wave, in order"); return c.r; }
  if (waves->items().size() > EncounterLimits::waves) c.err("$.body.waves", "more than " + std::to_string(EncounterLimits::waves) + " waves");
  for (size_t i = 0; i < waves->items().size(); i++) {
    auto& w = waves->items()[i]; std::string p = "$.body.waves[" + std::to_string(i) + "]";
    if (!w.is_object()) { c.err(p, "must be an object"); continue; }
    c.str(w, "name", p, false, detail::Limits::name);
    c.str(w, "description", p, false, detail::Limits::description);
    auto cr = w.get("creatures");
    if (!cr || !cr->is_array() || cr->items().empty()) { c.err(p + ".creatures", "required: a list of at least one creature"); continue; }
    if (cr->items().size() > EncounterLimits::creatures_per_wave) c.err(p + ".creatures", "more than " + std::to_string(EncounterLimits::creatures_per_wave) + " creatures");
    for (size_t j = 0; j < cr->items().size(); j++) {
      auto& t = cr->items()[j]; std::string q = p + ".creatures[" + std::to_string(j) + "]";
      if (!t.is_object()) { c.err(q, "must be an object"); continue; }
      c.is_like(t, q);
      c.str(t, "name", q, false, detail::Limits::name);
      if (auto n = t.get("count")) if (!detail::is_int(*n) || n->n < 1 || n->n > 1000) c.err(q + ".count", "must be an integer from 1 to 1000");
      if (auto bo = t.get("boss")) if (bo->type != json::Value::Bool) c.err(q + ".boss", "must be true or false");
      c.components(t.get("components"), q + ".components");
    }
  }
  return c.r;
}
/** One wave as a game spawns it: each creature's words, how many, and whether it's a boss. */
struct Spawn { std::string is, like, name; long long count = 1; bool boss = false; };
/** The waves of a valid encounter record, in order (call validate_encounter_record first). */
inline std::vector<std::vector<Spawn>> encounter_waves(const json::Value& r) {
  std::vector<std::vector<Spawn>> out;
  for (auto& w : r["body"]["waves"].items()) {
    std::vector<Spawn> wave;
    for (auto& t : w["creatures"].items()) {
      Spawn s; s.is = t["is"].str(); s.like = t["like"].str(s.is); s.name = t["name"].str(); s.count = (long long)t["count"].num(1); s.boss = t["boss"].type == json::Value::Bool && t["boss"].b;
      wave.push_back(s);
    }
    out.push_back(wave);
  }
  return out;
}

/** A world record. docs/world.md#reading-a-world-record-safely */
inline Validation validate_world(const json::Value& r) {
  using namespace detail;
  V c;
  if (!r.is_object()) { c.err("$", "must be an object"); return c.r; }
  c.envelope(r, "world");
  auto& b = r["body"];
  if (!b.is_object()) { c.err("$.body", "required object"); return c.r; }
  if (b["world"].str() != "continuum.world/0") c.err("$.body.world", "must be \"continuum.world/0\"");
  c.vocab(b);
  c.description(b, "$.body");
  c.rating(b);
  c.hints(b.get("hints"), "$.body.hints");
  std::set<std::string> place_ids, thing_ids, chunk_ids, table_ids;
  std::vector<std::pair<std::string, std::string>> used_tables;
  if (auto ch = b.get("chunks")) {
    if (!ch->is_array()) c.err("$.body.chunks", "must be a list");
    else for (size_t i = 0; i < ch->items().size(); i++) {
      auto& x = ch->items()[i]; std::string p = "$.body.chunks[" + std::to_string(i) + "]";
      if (!x.is_object()) { c.err(p, "must be an object"); continue; }
      if (auto id = c.str(x, "id", p, true, 0, SLUG)) { if (chunk_ids.count(*id)) c.err(p + ".id", "duplicate chunk id"); chunk_ids.insert(*id); }
      c.str(x, "ref", p, true, Limits::ref);
      c.description(x, p);
    }
  }
  auto pls = b.get("places");
  if (!pls || !pls->is_array() || pls->items().empty()) c.err("$.body.places", "must be a non-empty list");
  else {
    auto& places = pls->items();
    if (places.size() > Limits::places) c.err("$.body.places", "more than 256 places");
    for (size_t i = 0; i < places.size(); i++) {
      auto& pl = places[i]; std::string p = "$.body.places[" + std::to_string(i) + "]";
      if (!pl.is_object()) { c.err(p, "must be an object"); continue; }
      if (auto id = c.str(pl, "id", p, true, 0, SLUG)) { if (place_ids.count(*id)) c.err(p + ".id", "duplicate place id"); place_ids.insert(*id); }
      c.str(pl, "name", p, true, Limits::name);
      c.description(pl, p);
      auto sz = pl["size"].str(); if (sz != "small" && sz != "medium" && sz != "large") c.err(p + ".size", "must be small, medium or large");
      c.hints(pl.get("hints"), p + ".hints");
      if (auto th = pl.get("things")) {
        if (!th->is_array()) c.err(p + ".things", "must be a list");
        else {
          if (th->items().size() > Limits::things_per_place) c.err(p + ".things", "more than 256 things");
          for (size_t j = 0; j < th->items().size(); j++) {
            auto& t = th->items()[j]; std::string tp = p + ".things[" + std::to_string(j) + "]";
            c.thing_base(t, tp);
            if (!t.is_object()) continue;
            if (auto tid = c.str(t, "id", tp, true, 0, SLUG)) { if (thing_ids.count(*tid)) c.err(tp + ".id", "duplicate thing id"); thing_ids.insert(*tid); }
            c.pos(t.get("at"), tp + ".at");
            if (auto n = t.get("count")) if (!is_int(*n) || n->n < 1 || n->n > 1000) c.err(tp + ".count", "must be an integer from 1 to 1000");
            if (t.get("table")) if (auto tb = c.str(t, "table", tp, false, 0, SLUG)) used_tables.push_back({*tb, tp + ".table"});
          }
        }
      }
    }
    for (size_t i = 0; i < places.size(); i++) {
      auto& pl = places[i]; auto ex = pl.get("exits");
      if (!pl.is_object() || !ex) continue;
      std::string p = "$.body.places[" + std::to_string(i) + "].exits";
      if (!ex->is_array()) { c.err(p, "must be a list"); continue; }
      if (ex->items().size() > Limits::exits_per_place) c.err(p, "more than 32 exits");
      for (size_t j = 0; j < ex->items().size(); j++) {
        auto& e = ex->items()[j]; std::string ep = p + "[" + std::to_string(j) + "]";
        if (!e.is_object()) { c.err(ep, "must be an object"); continue; }
        if (auto to = c.str(e, "to", ep, true, 0, EXIT_TO)) {
          auto colon = to->find(':');
          if (colon != std::string::npos) { if (!chunk_ids.count(to->substr(0, colon))) c.err(ep + ".to", "chunk is not declared in body.chunks"); }
          else if (!place_ids.count(*to)) c.err(ep + ".to", "no place \"" + *to + "\"");
        }
        if (auto d = e.get("dir")) { static const std::set<std::string> dirs{"n", "e", "s", "w", "up", "down", "in", "out"}; if (!d->is_string() || !dirs.count(d->s)) c.err(ep + ".dir", "must be n, e, s, w, up, down, in or out"); }
        c.description(e, ep);
      }
    }
  }
  auto drs = b.get("doors");
  if (!drs || !drs->is_array() || drs->items().empty()) c.err("$.body.doors", "must be a non-empty list (visitors need a way in)");
  else {
    if (drs->items().size() > Limits::doors) c.err("$.body.doors", "more than 64 doors");
    std::set<std::string> door_ids;
    for (size_t i = 0; i < drs->items().size(); i++) {
      auto& d = drs->items()[i]; std::string p = "$.body.doors[" + std::to_string(i) + "]";
      if (!d.is_object()) { c.err(p, "must be an object"); continue; }
      if (auto id = c.str(d, "id", p, true, 0, SLUG)) { if (door_ids.count(*id)) c.err(p + ".id", "duplicate door id"); door_ids.insert(*id); }
      if (auto pl = c.str(d, "place", p, true, 0, SLUG)) if (!place_ids.count(*pl)) c.err(p + ".place", "no place \"" + *pl + "\" (a door must be in the main record)");
      c.pos(d.get("at"), p + ".at");
      c.description(d, p);
      if (auto l = d.get("link")) {
        if (!l->is_object()) c.err(p + ".link", "must be an object {world, door}");
        else {
          c.str(*l, "world", p + ".link", true, 0, WORLD_REF);
          c.str(*l, "door", p + ".link", true, 0, SLUG);
          if (l->get("description")) c.str(*l, "description", p + ".link", false, Limits::description);
        }
      }
    }
  }
  if (auto st = b.get("start")) if (!st->is_string() || !place_ids.count(st->s)) c.err("$.body.start", "no such place");
  if (auto tbs = b.get("tables")) {
    if (!tbs->is_object()) c.err("$.body.tables", "must be an object of tables by id");
    else for (auto& kv : tbs->fields()) {
      std::string p = "$.body.tables." + kv.first; auto& t = kv.second;
      if (!match(kv.first, SLUG)) c.err(p, "table id must be a-z0-9-");
      table_ids.insert(kv.first);
      if (!t.is_object()) { c.err(p, "must be an object"); continue; }
      if (t["roll"].str() != "continuum.roll/0") c.err(p + ".roll", "must be \"continuum.roll/0\"");
      if (auto vb = t.get("verb")) c.word(vb, p + ".verb", false);
      auto en = t.get("entries");
      if (!en || !en->is_array() || en->items().empty()) { c.err(p + ".entries", "must be a non-empty list"); continue; }
      if (en->items().size() > Limits::entries_per_table) c.err(p + ".entries", "more than 64 entries");
      for (size_t i = 0; i < en->items().size(); i++) {
        auto& e = en->items()[i]; std::string ep = p + ".entries[" + std::to_string(i) + "]";
        if (!e.is_object()) { c.err(ep, "must be an object"); continue; }
        auto w = e.get("weight"); if (!w || !is_int(*w) || w->n < 1 || w->n > 1000000) c.err(ep + ".weight", "must be an integer from 1 to 1000000");
        bool has_thing = e.get("thing") != nullptr;
        auto no = e.get("nothing"); bool nothing = no && no->type == json::Value::Bool && no->b;
        if (nothing && has_thing) c.err(ep, "has both \"nothing\" and \"thing\"");
        else if (!nothing && !has_thing) c.err(ep, "needs \"nothing\": true or a \"thing\"");
        if (no && !nothing) c.err(ep + ".nothing", "must be true if present");
        if (has_thing) c.thing_base(e["thing"], ep + ".thing");
        if (e.get("description")) c.str(e, "description", ep, false, Limits::description);
        if (auto sz = e.get("size")) {
          if (!sz->is_object() || !is_int((*sz)["min"]) || !is_int((*sz)["max"]) || !(*sz)["unit"].is_string()) c.err(ep + ".size", "must be {min, max, unit} with integer min and max");
          else if ((*sz)["min"].n > (*sz)["max"].n) c.err(ep + ".size", "min is greater than max");
        }
        if (auto vs = e.get("variants")) {
          bool bad = !vs->is_array() || vs->items().empty();
          for (auto& x : vs->items()) if (!x.is_string() || x.s.empty()) bad = true;
          if (bad) c.err(ep + ".variants", "must be a non-empty list of names");
        }
      }
    }
  }
  for (auto& u : used_tables) if (!table_ids.count(u.first)) c.err(u.second, "no table \"" + u.first + "\"");
  if (auto to = b.get("takeout")) {
    if (!to->is_array()) c.err("$.body.takeout", "must be a list");
    else for (size_t i = 0; i < to->items().size(); i++) {
      auto& t = to->items()[i]; std::string p = "$.body.takeout[" + std::to_string(i) + "]";
      if (!t.is_object()) { c.err(p, "must be an object"); continue; }
      if (auto from = c.str(t, "from", p, true)) {
        std::smatch m;
        if (!std::regex_match(*from, m, re(TAKEOUT_FROM))) c.err(p + ".from", "must be \"table:<id>\" or \"thing:<id>\"");
        else if (m[1] == "table" && !table_ids.count(m[2])) c.err(p + ".from", "no such table");
        else if (m[1] == "thing" && !thing_ids.count(m[2])) c.err(p + ".from", "no such thing");
      }
      c.description(t, p);
    }
  }
  return c.r;
}

/** Parse + validate untrusted text, with the size cap before parsing. */
inline Validation parse_world(const std::string& text, json::Value& out, size_t max_bytes = detail::Limits::bytes) {
  Validation v;
  if (text.size() > max_bytes) { v.ok = false; v.errors.push_back({"$", "record is " + std::to_string(text.size()) + " bytes, cap is " + std::to_string(max_bytes)}); return v; }
  try { out = json::parse(text); } catch (std::exception& e) { v.ok = false; v.errors.push_back({"$", std::string("not JSON: ") + e.what()}); return v; }
  return validate_world(out);
}

/** A chunk record against its main world record. docs/world.md#big-worlds-chunks */
inline Validation validate_chunk(const json::Value& r, const json::Value& main) {
  using namespace detail;
  V c;
  if (!r.is_object()) { c.err("$", "must be an object"); return c.r; }
  if (r["schema"].str() != "continuum.content/0") c.err("$.schema", "must be \"continuum.content/0\"");
  if (r["kind"].str() != "world") c.err("$.kind", "must be \"world\"");
  if (r["game"].str("\x01") != main["game"].str()) c.err("$.game", "must be the world's game");
  auto& b = r["body"];
  if (!b.is_object()) { c.err("$.body", "required object"); return c.r; }
  if (b["world"].str() != "continuum.world/0") c.err("$.body.world", "must be \"continuum.world/0\"");
  auto chunk_id = c.str(b, "chunk", "$.body", true, 0, SLUG);
  const json::Value* decl = nullptr;
  std::set<std::string> chunk_ids;
  for (auto& x : main["body"]["chunks"].items()) { chunk_ids.insert(x["id"].str()); if (chunk_id && x["id"].str() == *chunk_id) decl = &x; }
  if (chunk_id && !decl) c.err("$.body.chunk", "the world declares no such chunk");
  if (chunk_id && r["id"].str("\x01") != main["id"].str() + "#" + *chunk_id) c.err("$.id", "must be \"<world id>#<chunk>\"");
  for (const char* k : {"doors", "tables", "takeout", "chunks"}) if (b.get(k)) c.err(std::string("$.body.") + k, "not allowed in a chunk (keep it in the main record)");
  std::set<std::string> main_places, main_things, tables, mine;
  for (auto& p : main["body"]["places"].items()) { main_places.insert(p["id"].str()); for (auto& t : p["things"].items()) main_things.insert(t["id"].str()); }
  for (auto& kv : main["body"]["tables"].fields()) tables.insert(kv.first);
  auto pls = b.get("places");
  if (!pls || !pls->is_array() || pls->items().empty()) { c.err("$.body.places", "must be a non-empty list"); return c.r; }
  auto& places = pls->items();
  for (size_t i = 0; i < places.size(); i++) {
    auto& pl = places[i]; std::string p = "$.body.places[" + std::to_string(i) + "]";
    if (!pl.is_object()) { c.err(p, "must be an object"); continue; }
    if (auto id = c.str(pl, "id", p, true, 0, SLUG)) {
      if (main_places.count(*id) || mine.count(*id)) c.err(p + ".id", "place id is already used in this world");
      if (decl && decl->get("places")) { bool in = false; for (auto& x : (*decl)["places"].items()) if (x.str() == *id) in = true; if (!in) c.warn(p + ".id", "not in the main record's list for this chunk"); }
      mine.insert(*id);
    }
    c.str(pl, "name", p, true, Limits::name);
    c.description(pl, p);
    auto sz = pl["size"].str(); if (sz != "small" && sz != "medium" && sz != "large") c.err(p + ".size", "must be small, medium or large");
    for (size_t j = 0; j < pl["things"].items().size(); j++) {
      auto& t = pl["things"].items()[j]; std::string tp = p + ".things[" + std::to_string(j) + "]";
      c.thing_base(t, tp);
      if (!t.is_object()) continue;
      if (auto tid = c.str(t, "id", tp, true, 0, SLUG)) if (main_things.count(*tid)) c.err(tp + ".id", "thing id is already used in this world");
      c.pos(t.get("at"), tp + ".at");
      if (auto tb = t.get("table")) if (!tb->is_string() || !tables.count(tb->s)) c.err(tp + ".table", "no such table in the main record");
    }
  }
  for (size_t i = 0; i < places.size(); i++) {
    for (size_t j = 0; j < places[i]["exits"].items().size(); j++) {
      auto& e = places[i]["exits"].items()[j]; std::string ep = "$.body.places[" + std::to_string(i) + "].exits[" + std::to_string(j) + "]";
      auto to = c.str(e, "to", ep, true, 0, EXIT_TO);
      if (!to) continue;
      auto colon = to->find(':');
      if (colon != std::string::npos) {
        std::string ch = to->substr(0, colon), pid = to->substr(colon + 1);
        if (chunk_id && ch == *chunk_id ? !mine.count(pid) : !chunk_ids.count(ch)) c.err(ep + ".to", "can't resolve");
      } else if (!main_places.count(*to) && !mine.count(*to)) c.err(ep + ".to", "no such place in the main record or this chunk");
      c.description(e, ep);
    }
  }
  return c.r;
}

// ---------------------------------------------------------------- layout (docs/layout.md, continuum.layout/0)
struct Cell { long long x = 0, y = 0; };
struct Rect { std::string place; long long x = 0, y = 0, w = 0, h = 0; };
struct Path { std::string from, to; std::vector<Cell> points; };
struct Placed {
  std::string place, id, kind, as, is; // kind: "thing" | "door"; as: core noun, "door" or "marker"; is: empty for doors
  std::vector<Cell> cells;
  long long radius = -1; // area nouns (water, ground) only: fill a disc around cells[0], clipped to the place
};
struct Layout { std::vector<Rect> places; std::vector<Path> paths; std::vector<Placed> things; Rect bounds; };

/** Core nouns of continuum.vocab/0 (packages/world/vocab). */
inline bool core_noun(const std::string& n) {
  static const std::set<std::string> NOUNS{"ground", "water", "path", "structure", "plant", "rock", "item", "creature", "npc", "container", "seat", "light", "sign"};
  return NOUNS.count(n) > 0;
}

inline Layout layout(const json::Value& world) {
  const long long GAP = 6, TRIES = 64;
  const auto& b = world["body"];
  const auto& places = b["places"].items();
  if (places.empty()) throw std::runtime_error("world has no places");
  std::map<std::string, const json::Value*> by_id;
  for (auto& p : places) by_id[p["id"].str()] = &p;
  auto side = [&](const std::string& id) {
    std::string s = (*by_id[id])["size"].str();
    return s == "small" ? 12LL : s == "large" ? 32LL : 20LL;
  };
  std::map<std::string, Rect> rects;
  std::vector<std::string> order;
  auto overlaps = [&](const Rect& a, const Rect& c) {
    return a.x < c.x + c.w + GAP && c.x < a.x + a.w + GAP && a.y < c.y + c.h + GAP && c.y < a.y + a.h + GAP;
  };
  auto free_spot = [&](const Rect& r) { for (auto& kv : rects) if (overlaps(r, kv.second)) return false; return true; };
  auto center = [](const Rect& r) { return Cell{r.x + r.w / 2, r.y + r.h / 2}; };
  auto dir = [](const std::string& d, long long& dx, long long& dy) {
    dx = 1; dy = 0;
    if (d == "n" || d == "up") { dx = 0; dy = -1; } else if (d == "s" || d == "down") { dx = 0; dy = 1; }
    else if (d == "w" || d == "out") { dx = -1; dy = 0; }
  };

  std::string start = b["start"].str();
  if (!by_id.count(start)) start = places[0]["id"].str();
  rects[start] = Rect{start, 0, 0, side(start), side(start)};
  order.push_back(start);
  std::vector<std::pair<std::string, std::string>> edges;
  for (size_t i = 0; i < order.size(); i++) {
    Rect from = rects[order[i]];
    for (auto& ex : (*by_id[order[i]])["exits"].items()) {
      std::string to = ex["to"].str();
      if (!by_id.count(to)) continue;
      edges.emplace_back(order[i], to);
      if (rects.count(to)) continue;
      long long dx, dy; dir(ex["dir"].str(), dx, dy);
      long long s = side(to);
      Cell c = center(from);
      Rect r{to,
             dx > 0 ? from.x + from.w + GAP : dx < 0 ? from.x - GAP - s : c.x - s / 2,
             dy > 0 ? from.y + from.h + GAP : dy < 0 ? from.y - GAP - s : c.y - s / 2, s, s};
      for (long long t = 0; t < TRIES && !free_spot(r); t++) { r.x += dx * (s + GAP); r.y += dy * (s + GAP); }
      rects[to] = r;
      order.push_back(to);
    }
  }
  std::vector<std::string> unplaced;
  for (auto& p : places) if (!rects.count(p["id"].str())) unplaced.push_back(p["id"].str());
  if (!unplaced.empty()) {
    long long x = LLONG_MAX, y = LLONG_MIN;
    for (auto& kv : rects) { x = std::min(x, kv.second.x); y = std::max(y, kv.second.y + kv.second.h); }
    y += GAP;
    for (auto& id : unplaced) { long long s = side(id); rects[id] = Rect{id, x, y, s, s}; order.push_back(id); x += s + GAP; }
  }

  Layout L;
  std::set<std::pair<std::string, std::string>> seen;
  for (auto& e : edges) {
    auto k = e.first < e.second ? e : std::make_pair(e.second, e.first);
    if (!seen.insert(k).second) continue;
    Cell p = center(rects[e.first]), q = center(rects[e.second]);
    Path path{e.first, e.second, {}};
    if (p.x == q.x || p.y == q.y) path.points = {p, q}; else path.points = {p, Cell{q.x, p.y}, q};
    L.paths.push_back(path);
  }
  auto at = [](const Rect& r, const json::Value& a) {
    auto clamp = [](double v) { return v < 0 ? 0.0 : v > 1 ? 1.0 : v; };
    return Cell{r.x + (long long)std::floor(clamp(a["x"].num()) * double(r.w - 1) + 0.5),
                r.y + (long long)std::floor(clamp(a["y"].num()) * double(r.h - 1) + 0.5)};
  };
  for (auto& p : places) {
    const Rect& r = rects[p["id"].str()];
    long long loose = 0;
    for (auto& t : p["things"].items()) {
      std::string is = t["is"].str(), like = t["like"].str();
      std::string as = core_noun(is) ? is : core_noun(like) ? like : "marker";
      Cell base;
      if (t.get("at")) base = at(r, t["at"]);
      else { base = Cell{r.x + 2 + ((loose * 3) % (r.w - 4)), r.y + 2 + ((loose * 3) / (r.w - 4)) * 3}; loose++; }
      long long n = std::max(1LL, std::min((long long)t["count"].num(1), 64LL));
      Placed pl{p["id"].str(), t["id"].str(), "thing", as, is, {}, -1};
      for (long long i = 0; i < n; i++)
        pl.cells.push_back(Cell{std::min(r.x + r.w - 1, base.x + 2 * (i % 4)), std::min(r.y + r.h - 1, base.y + 2 * (i / 4))});
      if (as == "water" || as == "ground") pl.radius = std::min(r.w, r.h) / 3;
      L.things.push_back(pl);
    }
  }
  for (auto& d : b["doors"].items()) {
    std::string place = d["place"].str();
    if (!rects.count(place)) continue;
    const Rect& r = rects[place];
    L.things.push_back(Placed{place, d["id"].str(), "door", "door", "", {d.get("at") ? at(r, d["at"]) : center(r)}, -1});
  }
  long long x0 = LLONG_MAX, y0 = LLONG_MAX, x1 = LLONG_MIN, y1 = LLONG_MIN;
  for (auto& id : order) { const Rect& r = rects[id]; L.places.push_back(r); x0 = std::min(x0, r.x); y0 = std::min(y0, r.y); x1 = std::max(x1, r.x + r.w); y1 = std::max(y1, r.y + r.h); }
  L.bounds = Rect{"", x0, y0, x1 - x0, y1 - y0};
  return L;
}

// ---------------------------------------------------------------- write (publishing: JSON, thing records, model files)
// For the Publisher level: build a record, check it with validate_thing_record, write it with json::stringify.
// Voxel games: put a sculpture in a VoxelGrid and get the `model` component's files from write_vox and write_glb.
namespace json {
/** Compact JSON, keys in insertion order (what the size caps measure). Finite numbers only. */
inline std::string stringify(const Value& v) { std::string out; continuum::detail::write(v, out); return out; }
} // namespace json

/** An RFC 3339 UTC time with seconds, for `published`: rfc3339_utc(std::time(nullptr)). */
inline std::string rfc3339_utc(long long unix_seconds) {
  long long s = unix_seconds, days = s / 86400, rem = s % 86400;
  if (rem < 0) { rem += 86400; days--; }
  // civil_from_days (Howard Hinnant)
  long long z = days + 719468, era = (z >= 0 ? z : z - 146096) / 146097, doe = z - era * 146097;
  long long yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365, y = yoe + era * 400, doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
  long long mp = (5 * doy + 2) / 153, d = doy - (153 * mp + 2) / 5 + 1, m = mp + (mp < 10 ? 3 : -9);
  if (m <= 2) y++;
  char b[64];
  std::snprintf(b, sizeof b, "%04lld-%02lld-%02lldT%02lld:%02lld:%02lldZ", y, m, d, rem / 3600, rem / 60 % 60, rem % 60);
  return b;
}

/** What a `thing` record needs. Optional fields stay out of the record when empty. docs/content.md#thing */
struct ThingSpec {
  std::string game, id, name, author, published, license;
  std::string parent;                       // "" = an original (null)
  std::string supersedes;                   // "" = first version
  std::string is, like, description;        // like: a core noun (docs/vocabulary.md)
  std::string rating = "everyone";
  std::vector<std::string> palette;         // hints.palette, "#rrggbb", at most 16
  std::string style;                        // hints.style
  json::Object components;                  // size, model, your own `<game>/...`
  std::vector<std::pair<std::string, std::string>> assets; // file name -> blob id (or the file name before upload)
};
/** Builds the record. Check it with validate_thing_record before publishing. */
inline json::Value make_thing_record(const ThingSpec& s) {
  using json::Value; using json::Object;
  Object origin{{"author", s.author}, {"parent", s.parent.empty() ? Value() : Value(s.parent)}};
  if (!s.supersedes.empty()) origin.push_back({"supersedes", s.supersedes});
  origin.push_back({"game", s.game});
  Object thing{{"id", "thing"}, {"is", s.is}, {"like", s.like}, {"name", s.name}, {"description", s.description}};
  if (!s.palette.empty() || !s.style.empty()) {
    Object hints;
    if (!s.palette.empty()) { json::Array p; for (auto& c : s.palette) p.push_back(c); hints.push_back({"palette", p}); }
    if (!s.style.empty()) hints.push_back({"style", s.style});
    thing.push_back({"hints", hints});
  }
  if (!s.components.empty()) thing.push_back({"components", s.components});
  Object r{{"schema", "continuum.content/0"}, {"game", s.game}, {"kind", "thing"}, {"id", s.id}, {"name", s.name},
           {"origin", origin}, {"published", s.published}};
  if (!s.license.empty()) r.push_back({"license", s.license});
  if (!s.assets.empty()) { Object a; for (auto& kv : s.assets) a.push_back({kv.first, kv.second}); r.push_back({"assets", a}); }
  r.push_back({"body", Object{{"vocab", "continuum.vocab/0"}, {"rating", s.rating}, {"thing", thing}}});
  return r;
}

/** A block of voxels, Y up. cells[(y * sz + z) * sx + x]: 0 empty, else 1..255, a colour palette[c - 1] as 0xRRGGBB. */
struct VoxelGrid {
  int sx = 0, sy = 0, sz = 0;
  std::vector<uint8_t> cells;
  std::vector<uint32_t> palette;
  uint8_t at(int x, int y, int z) const {
    if (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz) return 0;
    return cells[(size_t(y) * sz + z) * sx + x];
  }
  bool valid() const {
    if (sx <= 0 || sy <= 0 || sz <= 0 || sx > 256 || sy > 256 || sz > 256 || palette.size() > 255) return false;
    if (cells.size() != size_t(sx) * sy * sz) return false;
    for (auto c : cells) if (c > palette.size()) return false;
    return true;
  }
};
namespace detail {
inline void put32(std::string& o, uint32_t v) { for (int i = 0; i < 4; i++) o += char((v >> (8 * i)) & 0xff); }
inline void putf(std::string& o, float f) { uint32_t u; std::memcpy(&u, &f, 4); put32(o, u); }
inline std::string hex_color(uint32_t rgb) { char b[8]; std::snprintf(b, sizeof b, "#%06x", rgb & 0xffffff); return b; }
inline float srgb_to_linear(float c) { return c <= 0.04045f ? c / 12.92f : std::pow((c + 0.055f) / 1.055f, 2.4f); }
} // namespace detail
inline std::string hex_color(uint32_t rgb) { return detail::hex_color(rgb); }

/** MagicaVoxel .vox (version 150), written Z up as docs/vocabulary.md says: (x, y, z) -> (x, sz - 1 - z, y).
 *  The `model` component then says "up": "z". Empty string if the grid isn't valid. */
inline std::string write_vox(const VoxelGrid& g) {
  if (!g.valid()) return "";
  std::string xyzi;
  uint32_t n = 0;
  for (int y = 0; y < g.sy; y++) for (int z = 0; z < g.sz; z++) for (int x = 0; x < g.sx; x++) {
    uint8_t c = g.at(x, y, z);
    if (!c) continue;
    xyzi += char(x); xyzi += char(g.sz - 1 - z); xyzi += char(y); xyzi += char(c);
    n++;
  }
  auto chunk = [](const char* id, const std::string& content) {
    std::string o(id, 4); detail::put32(o, uint32_t(content.size())); detail::put32(o, 0); return o + content;
  };
  std::string size; detail::put32(size, uint32_t(g.sx)); detail::put32(size, uint32_t(g.sz)); detail::put32(size, uint32_t(g.sy));
  std::string ix; detail::put32(ix, n); ix += xyzi;
  std::string rgba; // entry i is colour index i + 1
  for (int i = 0; i < 256; i++) {
    uint32_t c = i < int(g.palette.size()) ? g.palette[i] : 0;
    rgba += char((c >> 16) & 0xff); rgba += char((c >> 8) & 0xff); rgba += char(c & 0xff); rgba += char(i < int(g.palette.size()) ? 255 : 0);
  }
  std::string children = chunk("SIZE", size) + chunk("XYZI", ix) + chunk("RGBA", rgba);
  std::string main("MAIN", 4); detail::put32(main, 0); detail::put32(main, uint32_t(children.size()));
  std::string out("VOX ", 4); detail::put32(out, 150);
  return out + main + children;
}

/** glTF 2.0 binary: one mesh of the grid's outside faces, vertex colours (linear), metres, Y up, origin at the
 *  middle of the bottom. cell_m: metres per voxel. Empty string if the grid isn't valid or has no voxels. */
inline std::string write_glb(const VoxelGrid& g, float cell_m) {
  if (!g.valid() || !(cell_m > 0)) return "";
  std::vector<float> pos, nrm, col; std::vector<uint32_t> idx;
  static const int dirs[6][3] = {{1, 0, 0}, {-1, 0, 0}, {0, 1, 0}, {0, -1, 0}, {0, 0, 1}, {0, 0, -1}};
  float lo[3] = {1e30f, 1e30f, 1e30f}, hi[3] = {-1e30f, -1e30f, -1e30f};
  const float ox = g.sx * 0.5f, oz = g.sz * 0.5f;
  for (int y = 0; y < g.sy; y++) for (int z = 0; z < g.sz; z++) for (int x = 0; x < g.sx; x++) {
    uint8_t c = g.at(x, y, z);
    if (!c) continue;
    uint32_t rgb = g.palette[c - 1];
    float cr = detail::srgb_to_linear(((rgb >> 16) & 0xff) / 255.f), cg = detail::srgb_to_linear(((rgb >> 8) & 0xff) / 255.f), cb = detail::srgb_to_linear((rgb & 0xff) / 255.f);
    for (auto& d : dirs) {
      if (g.at(x + d[0], y + d[1], z + d[2])) continue;
      // the face's four corners, counter-clockwise seen from outside
      int axis = d[0] ? 0 : d[1] ? 1 : 2, sign = d[0] + d[1] + d[2];
      int u = (axis + 1) % 3, v = (axis + 2) % 3;
      if (sign < 0) std::swap(u, v);
      float base[3] = {float(x), float(y), float(z)};
      if (sign > 0) base[axis] += 1;
      uint32_t first = uint32_t(pos.size() / 3);
      for (int k = 0; k < 4; k++) {
        float p[3] = {base[0], base[1], base[2]};
        if (k == 1 || k == 2) p[u] += 1;
        if (k == 2 || k == 3) p[v] += 1;
        float w[3] = {(p[0] - ox) * cell_m, p[1] * cell_m, (p[2] - oz) * cell_m};
        for (int i = 0; i < 3; i++) { pos.push_back(w[i]); lo[i] = std::min(lo[i], w[i]); hi[i] = std::max(hi[i], w[i]); nrm.push_back(float(d[i])); }
        col.push_back(cr); col.push_back(cg); col.push_back(cb);
      }
      for (uint32_t k : {0u, 1u, 2u, 0u, 2u, 3u}) idx.push_back(first + k);
    }
  }
  if (idx.empty()) return "";
  std::string bin;
  for (float f : pos) detail::putf(bin, f);
  size_t nrm_off = bin.size(); for (float f : nrm) detail::putf(bin, f);
  size_t col_off = bin.size(); for (float f : col) detail::putf(bin, f);
  size_t idx_off = bin.size(); for (uint32_t i : idx) detail::put32(bin, i);
  size_t verts = pos.size() / 3;
  using json::Value; using json::Object; using json::Array;
  auto view = [&](size_t off, size_t len, int target) { return Value(Object{{"buffer", 0}, {"byteOffset", (long long)off}, {"byteLength", (long long)len}, {"target", target}}); };
  auto acc = [&](int v, int type, size_t count, const char* t) { return Object{{"bufferView", v}, {"componentType", type}, {"count", (long long)count}, {"type", t}}; };
  Object posacc = acc(0, 5126, verts, "VEC3");
  posacc.push_back({"min", Array{double(lo[0]), double(lo[1]), double(lo[2])}});
  posacc.push_back({"max", Array{double(hi[0]), double(hi[1]), double(hi[2])}});
  Value gltf = Object{
    {"asset", Object{{"version", "2.0"}, {"generator", "continuum.hpp"}}},
    {"scene", 0}, {"scenes", Array{Object{{"nodes", Array{0}}}}}, {"nodes", Array{Object{{"mesh", 0}}}},
    {"meshes", Array{Object{{"primitives", Array{Object{{"attributes", Object{{"POSITION", 0}, {"NORMAL", 1}, {"COLOR_0", 2}}}, {"indices", 3}, {"material", 0}}}}}}},
    {"materials", Array{Object{{"pbrMetallicRoughness", Object{{"baseColorFactor", Array{1, 1, 1, 1}}, {"metallicFactor", 0}, {"roughnessFactor", 1}}}}}},
    {"buffers", Array{Object{{"byteLength", (long long)bin.size()}}}},
    {"bufferViews", Array{view(0, nrm_off, 34962), view(nrm_off, col_off - nrm_off, 34962), view(col_off, idx_off - col_off, 34962), view(idx_off, bin.size() - idx_off, 34963)}},
    {"accessors", Array{posacc, acc(1, 5126, verts, "VEC3"), acc(2, 5126, verts, "VEC3"), acc(3, 5125, idx.size(), "SCALAR")}}};
  std::string js = json::stringify(gltf);
  while (js.size() % 4) js += ' ';
  while (bin.size() % 4) bin += '\0';
  std::string out("glTF", 4); detail::put32(out, 2); detail::put32(out, uint32_t(12 + 8 + js.size() + 8 + bin.size()));
  detail::put32(out, uint32_t(js.size())); out += "JSON"; out += js;
  detail::put32(out, uint32_t(bin.size())); out += std::string("BIN\0", 4); out += bin;
  return out;
}

// ---------------------------------------------------------------- model-read (a thing's model files into voxels)
// Same rules as packages/world/src/model.ts (conformance section model-read). Bytes are untrusted: caps first,
// every offset checked, an error string instead of a throw.
struct ModelRead { bool ok = false; std::string error; VoxelGrid grid; };
namespace detail {
struct ModelLimits { static constexpr size_t vox_bytes = 4u << 20, glb_bytes = 16u << 20, nodes = 1024, triangles = 1000000; static constexpr int axis = 256, depth = 32; static constexpr double samples = 20000000; };
inline ModelRead model_fail(const std::string& e) { ModelRead r; r.error = e; return r; }
inline uint32_t get32(const std::string& b, size_t o) { uint32_t v = 0; for (int i = 3; i >= 0; i--) v = (v << 8) | uint8_t(b[o + i]); return v; }
} // namespace detail
/** MagicaVoxel's default palette (no RGBA chunk): colour index c is entry c - 1, as 0xRRGGBB. */
inline const std::vector<uint32_t>& vox_default_palette() { static const std::vector<uint32_t> p{0xffffff, 0xffffcc, 0xffff99, 0xffff66, 0xffff33, 0xffff00, 0xffccff, 0xffcccc, 0xffcc99, 0xffcc66, 0xffcc33, 0xffcc00, 0xff99ff, 0xff99cc, 0xff9999, 0xff9966, 0xff9933, 0xff9900, 0xff66ff, 0xff66cc, 0xff6699, 0xff6666, 0xff6633, 0xff6600, 0xff33ff, 0xff33cc, 0xff3399, 0xff3366, 0xff3333, 0xff3300, 0xff00ff, 0xff00cc, 0xff0099, 0xff0066, 0xff0033, 0xff0000, 0xccffff, 0xccffcc, 0xccff99, 0xccff66, 0xccff33, 0xccff00, 0xccccff, 0xcccccc, 0xcccc99, 0xcccc66, 0xcccc33, 0xcccc00, 0xcc99ff, 0xcc99cc, 0xcc9999, 0xcc9966, 0xcc9933, 0xcc9900, 0xcc66ff, 0xcc66cc, 0xcc6699, 0xcc6666, 0xcc6633, 0xcc6600, 0xcc33ff, 0xcc33cc, 0xcc3399, 0xcc3366, 0xcc3333, 0xcc3300, 0xcc00ff, 0xcc00cc, 0xcc0099, 0xcc0066, 0xcc0033, 0xcc0000, 0x99ffff, 0x99ffcc, 0x99ff99, 0x99ff66, 0x99ff33, 0x99ff00, 0x99ccff, 0x99cccc, 0x99cc99, 0x99cc66, 0x99cc33, 0x99cc00, 0x9999ff, 0x9999cc, 0x999999, 0x999966, 0x999933, 0x999900, 0x9966ff, 0x9966cc, 0x996699, 0x996666, 0x996633, 0x996600, 0x9933ff, 0x9933cc, 0x993399, 0x993366, 0x993333, 0x993300, 0x9900ff, 0x9900cc, 0x990099, 0x990066, 0x990033, 0x990000, 0x66ffff, 0x66ffcc, 0x66ff99, 0x66ff66, 0x66ff33, 0x66ff00, 0x66ccff, 0x66cccc, 0x66cc99, 0x66cc66, 0x66cc33, 0x66cc00, 0x6699ff, 0x6699cc, 0x669999, 0x669966, 0x669933, 0x669900, 0x6666ff, 0x6666cc, 0x666699, 0x666666, 0x666633, 0x666600, 0x6633ff, 0x6633cc, 0x663399, 0x663366, 0x663333, 0x663300, 0x6600ff, 0x6600cc, 0x660099, 0x660066, 0x660033, 0x660000, 0x33ffff, 0x33ffcc, 0x33ff99, 0x33ff66, 0x33ff33, 0x33ff00, 0x33ccff, 0x33cccc, 0x33cc99, 0x33cc66, 0x33cc33, 0x33cc00, 0x3399ff, 0x3399cc, 0x339999, 0x339966, 0x339933, 0x339900, 0x3366ff, 0x3366cc, 0x336699, 0x336666, 0x336633, 0x336600, 0x3333ff, 0x3333cc, 0x333399, 0x333366, 0x333333, 0x333300, 0x3300ff, 0x3300cc, 0x330099, 0x330066, 0x330033, 0x330000, 0x00ffff, 0x00ffcc, 0x00ff99, 0x00ff66, 0x00ff33, 0x00ff00, 0x00ccff, 0x00cccc, 0x00cc99, 0x00cc66, 0x00cc33, 0x00cc00, 0x0099ff, 0x0099cc, 0x009999, 0x009966, 0x009933, 0x009900, 0x0066ff, 0x0066cc, 0x006699, 0x006666, 0x006633, 0x006600, 0x0033ff, 0x0033cc, 0x003399, 0x003366, 0x003333, 0x003300, 0x0000ff, 0x0000cc, 0x000099, 0x000066, 0x000033, 0xee0000, 0xdd0000, 0xbb0000, 0xaa0000, 0x880000, 0x770000, 0x550000, 0x440000, 0x220000, 0x110000, 0x00ee00, 0x00dd00, 0x00bb00, 0x00aa00, 0x008800, 0x007700, 0x005500, 0x004400, 0x002200, 0x001100, 0x0000ee, 0x0000dd, 0x0000bb, 0x0000aa, 0x000088, 0x000077, 0x000055, 0x000044, 0x000022, 0x000011, 0xeeeeee, 0xdddddd, 0xbbbbbb, 0xaaaaaa, 0x888888, 0x777777, 0x555555, 0x444444, 0x222222, 0x111111}; return p; }

/** Read the first model of a .vox file into a Y-up grid. up: the file's up axis as the model component says ("y"
 *  default; "z" for MagicaVoxel's own: file voxel (x, y, z) of size (X, Y, Z) -> grid (x, z, Y - 1 - y)). */
inline ModelRead read_vox(const std::string& b, const std::string& up = "y") {
  using detail::get32; using detail::model_fail;
  if (b.size() > detail::ModelLimits::vox_bytes) return model_fail("too big");
  if (b.size() < 20 || b.compare(0, 4, "VOX ") != 0 || b.compare(8, 4, "MAIN") != 0) return model_fail("not a vox file");
  bool has_size = false, has_vox = false; uint32_t size[3] = {0, 0, 0}; size_t vox_at = 0; uint32_t count = 0; long long rgba = -1;
  for (size_t o = 20; o < b.size();) {
    if (o + 12 > b.size()) return model_fail("truncated");
    uint64_t n = get32(b, o + 4), m = get32(b, o + 8), body = o + 12;
    if (body + n + m > b.size()) return model_fail("truncated");
    std::string kind = b.substr(o, 4);
    if (kind == "SIZE" && !has_size) {
      if (n < 12) return model_fail("truncated");
      for (int i = 0; i < 3; i++) size[i] = get32(b, body + 4 * i);
      has_size = true;
    } else if (kind == "XYZI" && has_size && !has_vox) {
      if (n < 4) return model_fail("truncated");
      count = get32(b, body);
      if (count > (n - 4) / 4.0) return model_fail("truncated");
      vox_at = body + 4; has_vox = true;
    } else if (kind == "RGBA" && rgba < 0) {
      if (n < 1024) return model_fail("truncated");
      rgba = (long long)body;
    }
    o = size_t(body + n + m);
  }
  if (!has_size || !has_vox) return model_fail("no model");
  for (auto s : size) if (s < 1 || s > uint32_t(detail::ModelLimits::axis)) return model_fail("size out of range");
  const bool z_up = up == "z";
  const int X = int(size[0]), Y = int(size[1]), Z = int(size[2]);
  ModelRead r; VoxelGrid& g = r.grid;
  g.sx = X; g.sy = z_up ? Z : Y; g.sz = z_up ? Y : Z;
  g.cells.assign(size_t(g.sx) * g.sy * g.sz, 0);
  for (uint32_t i = 0; i < count; i++) {
    size_t p = vox_at + 4 * size_t(i);
    int x = uint8_t(b[p]), y = uint8_t(b[p + 1]), z = uint8_t(b[p + 2]); uint8_t c = uint8_t(b[p + 3]);
    if (x >= X || y >= Y || z >= Z) return model_fail("voxel outside size");
    if (!c) continue;
    int gx = x, gy = z_up ? z : y, gz = z_up ? Y - 1 - y : z;
    g.cells[(size_t(gy) * g.sz + gz) * g.sx + gx] = c;
  }
  if (rgba < 0) g.palette = vox_default_palette();
  else for (int i = 0; i < 255; i++) { size_t p = size_t(rgba) + 4 * i; g.palette.push_back((uint32_t(uint8_t(b[p])) << 16) | (uint32_t(uint8_t(b[p + 1])) << 8) | uint8_t(b[p + 2])); }
  r.ok = true;
  return r;
}

namespace detail {
using Mat4 = std::array<double, 16>; // column-major, as glTF
inline Mat4 mat_mul(const Mat4& a, const Mat4& b) {
  Mat4 r{};
  for (int c = 0; c < 4; c++) for (int row = 0; row < 4; row++) { double s = 0; for (int k = 0; k < 4; k++) s += a[k * 4 + row] * b[c * 4 + k]; r[c * 4 + row] = s; }
  return r;
}
inline bool num_list(const json::Value* v, size_t n, std::vector<double>& out, std::vector<double> d) {
  if (!v) { out = std::move(d); return true; }
  if (!v->is_array() || v->items().size() != n) return false;
  out.clear(); for (auto& x : v->items()) { if (!x.is_number() || !std::isfinite(x.n)) return false; out.push_back(x.n); }
  return true;
}
inline bool node_matrix(const json::Value& node, Mat4& m) {
  std::vector<double> v;
  if (node.get("matrix")) { if (!num_list(node.get("matrix"), 16, v, {})) return false; std::copy(v.begin(), v.end(), m.begin()); return true; }
  std::vector<double> t, q, s;
  if (!num_list(node.get("translation"), 3, t, {0, 0, 0}) || !num_list(node.get("rotation"), 4, q, {0, 0, 0, 1}) || !num_list(node.get("scale"), 3, s, {1, 1, 1})) return false;
  double x = q[0], y = q[1], z = q[2], w = q[3];
  double r[16] = {1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
                  2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
                  2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, 0, 0, 0, 1};
  m = {r[0] * s[0], r[1] * s[0], r[2] * s[0], 0, r[4] * s[1], r[5] * s[1], r[6] * s[1], 0, r[8] * s[2], r[9] * s[2], r[10] * s[2], 0, t[0], t[1], t[2], 1};
  return true;
}
inline int to_srgb8(double c) {
  double v = c <= 0 ? 0 : c >= 1 ? 1 : c <= 0.0031308 ? 12.92 * c : 1.055 * std::pow(c, 1 / 2.4) - 0.055;
  return int(std::floor(v * 255 + 0.5));
}
inline bool index_of(const json::Value* v, size_t size, size_t& out) {
  if (!v || !v->is_number() || !std::isfinite(v->n) || std::floor(v->n) != v->n || v->n < 0 || v->n >= double(size)) return false;
  out = size_t(v->n); return true;
}
struct Accessor { size_t count = 0; int comps = 0, type = 0, size = 0; size_t base = 0, stride = 0; const std::string* bin = nullptr;
  double get(size_t k, int c) const {
    size_t p = base + k * stride + size_t(c) * size; const unsigned char* d = reinterpret_cast<const unsigned char*>(bin->data()) + p;
    switch (type) {
      case 5126: { float f; std::memcpy(&f, d, 4); return f; }
      case 5125: { uint32_t u; std::memcpy(&u, d, 4); return u; }
      case 5123: { uint16_t u; std::memcpy(&u, d, 2); return u; }
      case 5121: return d[0];
      case 5122: { int16_t u; std::memcpy(&u, d, 2); return u; }
      default: return int8_t(d[0]);
    }
  }
};
} // namespace detail

/** Turn a .glb into voxels, cell_m metres per cell (see packages/world/src/model.ts glbToVoxels for the exact
 *  rule): default scene, node matrix/TRS, triangles, COLOR_0 times baseColorFactor, surface only, lattice from
 *  the lowest corner of the triangles, palette in order of first use. Textures are not read. */
inline ModelRead glb_to_voxels(const std::string& b, double cell_m) {
  using detail::get32; using detail::model_fail; using detail::Mat4; using detail::Accessor;
  if (!(cell_m > 0 && std::isfinite(cell_m))) return model_fail("bad cell size");
  if (b.size() > detail::ModelLimits::glb_bytes) return model_fail("too big");
  if (b.size() < 20 || b.compare(0, 4, "glTF") != 0) return model_fail("not a glb file");
  if (get32(b, 4) != 2) return model_fail("not glTF 2");
  if (get32(b, 8) != b.size()) return model_fail("length mismatch");
  uint64_t jlen = get32(b, 12);
  if (get32(b, 16) != 0x4e4f534au || 20 + jlen > b.size()) return model_fail("bad json chunk");
  json::Value gl;
  try { gl = json::parse(b.substr(20, size_t(jlen))); } catch (...) { return model_fail("bad json chunk"); }
  if (!gl.is_object()) return model_fail("bad json chunk");
  std::string bin; bool has_bin = false;
  uint64_t bo = 20 + jlen;
  if (bo + 8 <= b.size()) {
    uint64_t blen = get32(b, size_t(bo));
    if (get32(b, size_t(bo + 4)) != 0x004e4942u || bo + 8 + blen > b.size()) return model_fail("bad bin chunk");
    bin = b.substr(size_t(bo + 8), size_t(blen)); has_bin = true;
  }
  const auto& accessors = gl["accessors"].items(); const auto& views = gl["bufferViews"].items(); const auto& buffers = gl["buffers"].items();
  const auto& meshes = gl["meshes"].items(); const auto& nodes = gl["nodes"].items(); const auto& materials = gl["materials"].items();
  if (nodes.size() > detail::ModelLimits::nodes) return model_fail("too many nodes");
  auto nonneg_int = [](const json::Value* v, double d, double& out) {
    if (!v) { out = d; return d >= 0; }
    if (!v->is_number() || !std::isfinite(v->n) || std::floor(v->n) != v->n || v->n < 0) return false;
    out = v->n; return true;
  };
  auto reader = [&](const json::Value* iv, Accessor& out) -> std::string {
    size_t ai; if (!detail::index_of(iv, accessors.size(), ai) || !accessors[ai].is_object()) return "bad accessor";
    const auto& a = accessors[ai];
    if (a.get("sparse")) return "sparse accessors not supported";
    std::string t = a["type"].str();
    int comps = t == "SCALAR" ? 1 : t == "VEC2" ? 2 : t == "VEC3" ? 3 : t == "VEC4" ? 4 : 0;
    double ct = a["componentType"].num(-1);
    int size = ct == 5120 || ct == 5121 ? 1 : ct == 5122 || ct == 5123 ? 2 : ct == 5125 || ct == 5126 ? 4 : 0;
    double count = 0;
    if (!comps || !size || !a.get("count") || !nonneg_int(a.get("count"), 0, count)) return "bad accessor";
    size_t vi; if (!detail::index_of(a.get("bufferView"), views.size(), vi) || !views[vi].is_object()) return "bad accessor";
    const auto& v = views[vi];
    size_t bi; bool has_buf = detail::index_of(v.get("buffer"), buffers.size(), bi);
    if (!has_buf || bi != 0 || buffers[bi].get("uri") || !has_bin) return "external buffers not supported";
    double vo = 0, vl = 0, ao = 0;
    if (!nonneg_int(v.get("byteOffset"), 0, vo) || !v.get("byteLength") || !nonneg_int(v.get("byteLength"), 0, vl) || !nonneg_int(a.get("byteOffset"), 0, ao) || vo + vl > double(bin.size())) return "bad accessor";
    double elem = comps * size, stride = 0;
    if (!nonneg_int(v.get("byteStride"), elem, stride) || stride < elem) return "bad accessor";
    if (count > 0 && ao + stride * (count - 1) + elem > vl) return "bad accessor";
    out.count = size_t(count); out.comps = comps; out.type = int(ct); out.size = size; out.base = size_t(vo + ao); out.stride = size_t(stride); out.bin = &bin;
    return "";
  };
  struct Tri { double a[4], b[4], c[4]; uint32_t rgb; };
  std::vector<Tri> tris;
  auto draw = [&](const json::Value& mesh, const Mat4& m) -> std::string {
    for (const auto& prim : mesh["primitives"].items()) {
      if (!prim.is_object()) return "bad mesh";
      const json::Value* mode = prim.get("mode");
      if ((mode ? mode->num(-1) : 4) != 4) continue;
      const json::Value& attrs = prim["attributes"];
      Accessor pos; std::string e = reader(attrs.get("POSITION"), pos);
      if (!e.empty()) return e;
      if (pos.type != 5126 || pos.comps != 3) return "bad accessor";
      Accessor col; bool has_col = false;
      if (attrs.get("COLOR_0")) {
        e = reader(attrs.get("COLOR_0"), col); if (!e.empty()) return e;
        if ((col.type != 5126 && col.type != 5121 && col.type != 5123) || col.comps < 3 || col.count < pos.count) return "bad accessor";
        has_col = true;
      }
      Accessor idx; bool has_idx = false;
      if (prim.get("indices")) {
        e = reader(prim.get("indices"), idx); if (!e.empty()) return e;
        if ((idx.type != 5121 && idx.type != 5123 && idx.type != 5125) || idx.comps != 1) return "bad accessor";
        has_idx = true;
      }
      double factor[4] = {1, 1, 1, 1};
      size_t mi;
      if (detail::index_of(prim.get("material"), materials.size(), mi)) {
        std::vector<double> f;
        if (detail::num_list(materials[mi]["pbrMetallicRoughness"].get("baseColorFactor"), 4, f, {1, 1, 1, 1}) && materials[mi]["pbrMetallicRoughness"].get("baseColorFactor")) for (int i = 0; i < 4; i++) factor[i] = f[i];
      }
      size_t n = has_idx ? idx.count : pos.count;
      auto vert = [&](size_t k, double out[4]) {
        double i = has_idx ? idx.get(k, 0) : double(k);
        if (i >= double(pos.count)) return false;
        size_t ii = size_t(i);
        double x = pos.get(ii, 0), y = pos.get(ii, 1), z = pos.get(ii, 2);
        out[0] = m[0] * x + m[4] * y + m[8] * z + m[12]; out[1] = m[1] * x + m[5] * y + m[9] * z + m[13]; out[2] = m[2] * x + m[6] * y + m[10] * z + m[14]; out[3] = i;
        return true;
      };
      auto colour = [&](size_t i) {
        auto norm = [&](int c) { return !has_col ? 1.0 : col.type == 5126 ? col.get(i, c) : col.type == 5121 ? col.get(i, c) / 255 : col.get(i, c) / 65535; };
        return (uint32_t(detail::to_srgb8(norm(0) * factor[0])) << 16) | (uint32_t(detail::to_srgb8(norm(1) * factor[1])) << 8) | uint32_t(detail::to_srgb8(norm(2) * factor[2]));
      };
      for (size_t t = 0; t + 2 < n; t += 3) {
        if (tris.size() >= detail::ModelLimits::triangles) return "too many triangles";
        Tri tr;
        if (!vert(t, tr.a) || !vert(t + 1, tr.b) || !vert(t + 2, tr.c)) return "index out of range";
        for (int i = 0; i < 4; i++) if (!std::isfinite(tr.a[i]) || !std::isfinite(tr.b[i]) || !std::isfinite(tr.c[i])) return "bad position";
        tr.rgb = colour(size_t(tr.a[3]));
        tris.push_back(tr);
      }
    }
    return "";
  };
  std::vector<bool> seen(nodes.size(), false);
  std::function<std::string(const json::Value*, const Mat4&, int)> visit = [&](const json::Value* nv, const Mat4& parent, int depth) -> std::string {
    size_t ni; if (!detail::index_of(nv, nodes.size(), ni) || !nodes[ni].is_object() || seen[ni]) return "bad node";
    if (depth > detail::ModelLimits::depth) return "nodes too deep";
    seen[ni] = true;
    Mat4 local; if (!detail::node_matrix(nodes[ni], local)) return "bad node";
    Mat4 m = detail::mat_mul(parent, local);
    if (nodes[ni].get("mesh")) {
      size_t mi; if (!detail::index_of(nodes[ni].get("mesh"), meshes.size(), mi)) return "bad mesh";
      std::string e = draw(meshes[mi], m); if (!e.empty()) return e;
    }
    for (const auto& ch : nodes[ni]["children"].items()) { std::string e = visit(&ch, m, depth + 1); if (!e.empty()) return e; }
    return "";
  };
  const auto& scenes = gl["scenes"].items();
  size_t si = 0; { const json::Value* s = gl.get("scene"); if (s && s->is_number() && std::floor(s->n) == s->n) si = s->n < 0 ? SIZE_MAX : size_t(s->n); }
  const Mat4 id = {1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1};
  if (si < scenes.size()) for (const auto& ni : scenes[si]["nodes"].items()) { std::string e = visit(&ni, id, 0); if (!e.empty()) return model_fail(e); }
  if (tris.empty()) return model_fail("no triangles");

  double lo[3] = {INFINITY, INFINITY, INFINITY};
  for (auto& t : tris) for (const double* p : {t.a, t.b, t.c}) for (int i = 0; i < 3; i++) if (p[i] < lo[i]) lo[i] = p[i];
  std::map<std::array<long long, 3>, uint32_t> marks; std::vector<std::array<long long, 3>> order;
  const double half = cell_m / 2; double samples = 0;
  for (auto& t : tris) {
    const double* a = t.a; const double* b2 = t.b; const double* c = t.c;
    double e1[3] = {b2[0] - a[0], b2[1] - a[1], b2[2] - a[2]}, e2[3] = {c[0] - a[0], c[1] - a[1], c[2] - a[2]};
    double nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
    double len = std::sqrt(nx * nx + ny * ny + nz * nz);
    if (!(len > 0)) continue;
    double inx = -nx / len * half, iny = -ny / len * half, inz = -nz / len * half;
    double e3[3] = {c[0] - b2[0], c[1] - b2[1], c[2] - b2[2]};
    double edge = std::max({std::sqrt(e1[0] * e1[0] + e1[1] * e1[1] + e1[2] * e1[2]), std::sqrt(e2[0] * e2[0] + e2[1] * e2[1] + e2[2] * e2[2]), std::sqrt(e3[0] * e3[0] + e3[1] * e3[1] + e3[2] * e3[2])});
    double kd = std::max(1.0, std::ceil(edge / half));
    samples += kd * kd;
    if (samples > detail::ModelLimits::samples) return model_fail("too big for cell_m");
    long long k = (long long)kd;
    auto mark = [&](double u, double v) {
      double px = a[0] + u * e1[0] + v * e2[0] + inx - lo[0], py = a[1] + u * e1[1] + v * e2[1] + iny - lo[1], pz = a[2] + u * e1[2] + v * e2[2] + inz - lo[2];
      std::array<long long, 3> key{(long long)std::floor(px / cell_m), (long long)std::floor(py / cell_m), (long long)std::floor(pz / cell_m)};
      if (marks.emplace(key, t.rgb).second) order.push_back(key);
    };
    for (long long i = 0; i < k; i++) for (long long j = 0; i + j < k; j++) {
      mark((double(i) + 1.0 / 3) / double(k), (double(j) + 1.0 / 3) / double(k));
      if (i + j < k - 1) mark((double(i) + 2.0 / 3) / double(k), (double(j) + 2.0 / 3) / double(k));
    }
  }
  if (marks.empty()) return model_fail("no triangles");
  long long mn[3] = {LLONG_MAX, LLONG_MAX, LLONG_MAX}, mx[3] = {LLONG_MIN, LLONG_MIN, LLONG_MIN};
  for (auto& p : order) for (int i = 0; i < 3; i++) { mn[i] = std::min(mn[i], p[i]); mx[i] = std::max(mx[i], p[i]); }
  for (int i = 0; i < 3; i++) if (mx[i] - mn[i] + 1 > detail::ModelLimits::axis) return model_fail("too big for cell_m");
  ModelRead r; VoxelGrid& g = r.grid;
  g.sx = int(mx[0] - mn[0] + 1); g.sy = int(mx[1] - mn[1] + 1); g.sz = int(mx[2] - mn[2] + 1);
  g.cells.assign(size_t(g.sx) * g.sy * g.sz, 0);
  std::map<uint32_t, uint8_t> slot;
  for (auto& p : order) {
    uint32_t rgb = marks[p]; uint8_t c;
    auto it = slot.find(rgb);
    if (it != slot.end()) c = it->second;
    else if (g.palette.size() < 255) { g.palette.push_back(rgb); c = uint8_t(g.palette.size()); slot[rgb] = c; }
    else {
      size_t best = 0; long long bd = LLONG_MAX;
      for (size_t i = 0; i < g.palette.size(); i++) {
        long long dr = (long long)((g.palette[i] >> 16) & 255) - ((rgb >> 16) & 255), dg = (long long)((g.palette[i] >> 8) & 255) - ((rgb >> 8) & 255), db = (long long)(g.palette[i] & 255) - (rgb & 255);
        long long d = dr * dr + dg * dg + db * db; if (d < bd) { bd = d; best = i; }
      }
      c = uint8_t(best + 1);
    }
    g.cells[(size_t(p[1] - mn[1]) * g.sz + size_t(p[2] - mn[2])) * g.sx + size_t(p[0] - mn[0])] = c;
  }
  r.ok = true;
  return r;
}

// ---------------------------------------------------------------- store (fetch and publish with your own HTTP code)
// Pure steps (conformance section store): each builds a request or reads an answer. fetch_record / fetch_world /
// upload / publish_files run them through an Http function you pass (libcurl, your engine's HTTP, anything).
// Same rules as packages/world/src/store.ts. Testnet only by default. Bytes from the network are untrusted.
struct HttpRequest { std::string method, url, body; std::vector<std::pair<std::string, std::string>> headers; };
struct HttpResponse { int status = 0; std::string body; };
using Http = std::function<HttpResponse(const HttpRequest&)>;
struct StoreConfig {
  std::string aggregator = "https://aggregator.walrus-testnet.walrus.space";
  std::string publisher = "https://walrus-testnet-publisher.nodes.guru";
  std::string graphql = "https://graphql.testnet.sui.io/graphql";
  int max_epochs = 53;   // testnet stores at most 53 epochs (days) ahead
  int renew_within = 7;  // re-store when a blob ends within this many epochs
};
struct Step { bool ok = false; std::string error, step; HttpRequest request; };
struct Checked { bool ok = false; std::string error; };
struct RefFound { bool ok = false; std::string error, ref; };
struct Uploaded { bool ok = false; std::string error, ref, blob_id; bool has_end = false; long long end_epoch = 0; bool fresh = false; };
struct StoredFile { std::string sha256, ref; bool has_end = false; long long end_epoch = 0; };
struct PlanItem { std::string name, action; }; // action: upload, renew or keep
struct Superseded { bool ok = false; std::string error; json::Value record; };

namespace detail {
inline const char* store_ref_error() { return "not a fetchable reference (walrus:, sui: or https://)"; }
inline bool walrus_ref(const std::string& r, std::string* blob = nullptr) { if (!match(r, "walrus:[A-Za-z0-9_-]{43}")) return false; if (blob) *blob = r.substr(7); return true; }
inline bool sui_ref(const std::string& r) { return match(r, "sui:0x[0-9a-fA-F]{1,64}"); }
inline bool https_ref(const std::string& r) { return match(r, "https://[^\\s#]+"); }
inline bool truthy(const json::Value* v) { return v && !(v->is_null() || (v->type == json::Value::Bool && !v->b) || (v->is_number() && (v->n == 0 || std::isnan(v->n))) || (v->is_string() && v->s.empty())); }
inline bool same_value(const json::Value* a, const json::Value* b) { // JavaScript ===
  if (!a || !b) return !a && !b;
  if (a->type != b->type) return false;
  switch (a->type) { case json::Value::Null: return true; case json::Value::Bool: return a->b == b->b; case json::Value::Number: return a->n == b->n; case json::Value::String: return a->s == b->s; default: return false; }
}
} // namespace detail

/** Is this a reference a reader can fetch: walrus:<blob id>, sui:<ContentRef id>, or https://…? */
inline bool is_fetchable_ref(const std::string& r) { return detail::len16(r) <= detail::Limits::ref && (detail::walrus_ref(r) || detail::sui_ref(r) || detail::https_ref(r)); }

/** The first request for a reference: walrus: and https: GET the record ("record"); sui: POSTs a GraphQL query
 *  ("content-ref") whose answer sui_blob turns into a walrus: reference. */
inline Step ref_request(const std::string& ref, const StoreConfig& cfg = {}) {
  Step s;
  if (!is_fetchable_ref(ref)) { s.error = detail::store_ref_error(); return s; }
  s.ok = true; s.step = "record"; s.request.method = "GET";
  std::string blob;
  if (detail::walrus_ref(ref, &blob)) s.request.url = cfg.aggregator + "/v1/blobs/" + blob;
  else if (detail::sui_ref(ref)) {
    s.step = "content-ref"; s.request.method = "POST"; s.request.url = cfg.graphql;
    s.request.body = json::stringify(json::Value(json::Object{{"query", "{ object(address: \"" + ref.substr(4) + "\") { asMoveObject { contents { json } } } }"}}));
    s.request.headers = {{"content-type", "application/json"}};
  } else s.request.url = ref;
  return s;
}
/** Read a ContentRef's GraphQL answer: the walrus: reference of the record it points at. */
inline RefFound sui_blob(const std::string& answer) {
  RefFound r; json::Value j;
  try { j = json::parse(answer); } catch (...) { r.error = "answer is not JSON"; return r; }
  auto& b = j["data"]["object"]["asMoveObject"]["contents"]["json"]["blob_id"];
  if (!b.is_string() || !detail::match(b.s, "[A-Za-z0-9_-]{43}")) { r.error = "not a ContentRef with a blob_id"; return r; }
  r.ok = true; r.ref = "walrus:" + b.s; return r;
}
/** Check a fetched record's answer before parsing: 2xx and at most 512 KB. */
inline Checked record_answer(int status, size_t bytes) {
  Checked c;
  if (status < 200 || status >= 300) { c.error = "HTTP " + std::to_string(status); return c; }
  if (bytes > detail::Limits::bytes) { c.error = "over " + std::to_string(detail::Limits::bytes) + " bytes"; return c; }
  c.ok = true; return c;
}
/** The chunk records a world points at, in order: (chunk id, ref). Fetch them, or skip them and show their doors closed. */
inline std::vector<std::pair<std::string, std::string>> chunk_refs(const json::Value& world) {
  std::vector<std::pair<std::string, std::string>> out;
  for (auto& c : world["body"]["chunks"].items()) if (c["id"].is_string() && c["ref"].is_string() && is_fetchable_ref(c["ref"].s)) out.push_back({c["id"].s, c["ref"].s});
  return out;
}
/** The upload request for one file (asset or record): PUT its bytes (set request.body) to the publisher. */
inline Step upload_request(double epochs, const StoreConfig& cfg = {}) {
  Step s;
  if (!(std::floor(epochs) == epochs && epochs >= 1 && epochs <= cfg.max_epochs)) { s.error = "epochs must be 1 to " + std::to_string(cfg.max_epochs); return s; }
  s.ok = true; s.request.method = "PUT"; s.request.url = cfg.publisher + "/v1/blobs?epochs=" + std::to_string((long long)epochs);
  return s;
}
/** Read the publisher's answer: the blob's reference and end epoch; fresh is false when those bytes were already stored. */
inline Uploaded upload_answer(int status, const std::string& answer) {
  Uploaded u;
  if (status < 200 || status >= 300) { u.error = "HTTP " + std::to_string(status); return u; }
  json::Value j;
  try { j = json::parse(answer); } catch (...) { u.error = "answer is not JSON"; return u; }
  const json::Value* fresh = j["newlyCreated"].get("blobObject");
  bool is_fresh = detail::truthy(fresh);
  const json::Value& id = is_fresh ? (*fresh)["blobId"] : j["alreadyCertified"]["blobId"];
  if (!id.is_string() || !detail::match(id.s, "[A-Za-z0-9_-]{43}")) { u.error = "no blob id in the answer"; return u; }
  const json::Value& end = is_fresh ? (*fresh)["storage"]["endEpoch"] : j["alreadyCertified"]["endEpoch"];
  u.ok = true; u.blob_id = id.s; u.ref = "walrus:" + id.s; u.fresh = is_fresh;
  if (detail::is_int(end)) { u.has_end = true; u.end_epoch = (long long)end.n; }
  return u;
}
/** What to send when publishing again, per file (name, sha256 of its bytes): upload if new or changed; renew if
 *  unchanged but its blob ends within renew_within epochs (or its end is unknown); else keep. Assets before the record. */
inline std::vector<PlanItem> publish_plan(const std::vector<std::pair<std::string, std::string>>& files, const std::map<std::string, StoredFile>& stored, long long epoch, const StoreConfig& cfg = {}) {
  std::vector<PlanItem> out;
  for (auto& f : files) {
    auto it = stored.find(f.first);
    if (it == stored.end() || it->second.sha256 != f.second) out.push_back({f.first, "upload"});
    else if (!it->second.has_end || it->second.end_epoch - epoch <= cfg.renew_within) out.push_back({f.first, "renew"});
    else out.push_back({f.first, "keep"});
  }
  return out;
}
/** A new version of a record: same game, kind and id; origin.supersedes = the version it replaces; parent kept. */
inline Superseded supersede(const json::Value& next, const json::Value& previous, const std::string& previous_ref) {
  Superseded s;
  if (!is_fetchable_ref(previous_ref)) { s.error = "previous reference is not fetchable"; return s; }
  if (!(next.is_object() || next.is_array()) || !(previous.is_object() || previous.is_array())) { s.error = "records must be objects"; return s; }
  for (const char* k : {"game", "kind", "id"}) if (!detail::same_value(next.get(k), previous.get(k))) { s.error = std::string("different ") + k + ": a new record, not a version"; return s; }
  const json::Value* pp = previous["origin"].get("parent");
  json::Value prev_parent = pp && !pp->is_null() ? *pp : json::Value();
  json::Value rec = json::parse(json::stringify(next)); // a deep copy
  auto origin = rec.get("origin");
  if (!origin || !(origin->is_object() || origin->is_array())) { s.error = "record has no origin"; return s; }
  const json::Value* np = origin->get("parent");
  json::Value next_parent = np && !np->is_null() ? *np : json::Value();
  if (!detail::same_value(&next_parent, &prev_parent)) { s.error = "parent changed: keep the same parent in every version"; return s; }
  if (origin->is_object()) {
    auto& f = *origin->o; bool set = false;
    for (auto& kv : f) if (kv.first == "supersedes") { kv.second = previous_ref; set = true; }
    if (!set) f.push_back({"supersedes", previous_ref});
  }
  s.ok = true; s.record = rec; return s;
}

/** SHA-256 of bytes as base64url without padding (43 characters): what publish_plan compares. */
inline std::string sha256_b64url(const std::string& data) {
  static const uint32_t K[64] = {0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2};
  uint32_t h[8] = {0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19};
  std::string m = data; uint64_t bits = uint64_t(data.size()) * 8;
  m += char(0x80); while (m.size() % 64 != 56) m += char(0);
  for (int i = 7; i >= 0; i--) m += char((bits >> (8 * i)) & 0xff);
  auto rotr = [](uint32_t x, int n) { return (x >> n) | (x << (32 - n)); };
  for (size_t off = 0; off < m.size(); off += 64) {
    uint32_t w[64];
    for (int i = 0; i < 16; i++) w[i] = (uint32_t(uint8_t(m[off + 4 * i])) << 24) | (uint32_t(uint8_t(m[off + 4 * i + 1])) << 16) | (uint32_t(uint8_t(m[off + 4 * i + 2])) << 8) | uint8_t(m[off + 4 * i + 3]);
    for (int i = 16; i < 64; i++) { uint32_t s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >> 3), s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >> 10); w[i] = w[i - 16] + s0 + w[i - 7] + s1; }
    uint32_t a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
    for (int i = 0; i < 64; i++) {
      uint32_t t1 = hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i];
      uint32_t t2 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c));
      hh = g; g = f; f = e; e = d + t1; d = c; c = b; b = a; a = t1 + t2;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  std::string raw; for (auto v : h) for (int i = 3; i >= 0; i--) raw += char((v >> (8 * i)) & 0xff);
  static const char* A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  std::string out; int val = 0, bitsn = -6;
  for (unsigned char ch : raw) { val = ((val << 8) | ch) & 0xffffff; bitsn += 8; while (bitsn >= 0) { out += A[(val >> bitsn) & 0x3f]; bitsn -= 6; } }
  if (bitsn > -6) out += A[(val << (-bitsn)) & 0x3f];
  return out;
}

// ---- the same steps run through your HTTP function
struct Fetched { bool ok = false; std::string error, text; std::vector<std::string> known_refs; };
/** Fetch a record's text by reference (walrus:, sui: via its ContentRef, https:), capped at 512 KB. Parse and
 *  validate it next; it's untrusted. known_refs: the refs it was fetched as (for checkTakeout-style checks). */
inline Fetched fetch_record(const std::string& ref, const Http& http, const StoreConfig& cfg = {}) {
  Fetched f; Step s = ref_request(ref, cfg);
  if (!s.ok) { f.error = s.error; return f; }
  f.known_refs.push_back(ref);
  if (s.step == "content-ref") {
    HttpResponse a = http(s.request);
    if (a.status < 200 || a.status >= 300) { f.error = "HTTP " + std::to_string(a.status); return f; }
    RefFound w = sui_blob(a.body);
    if (!w.ok) { f.error = w.error; return f; }
    f.known_refs.push_back(w.ref);
    s = ref_request(w.ref, cfg);
  }
  HttpResponse r = http(s.request);
  Checked c = record_answer(r.status, r.body.size());
  if (!c.ok) { f.error = c.error; return f; }
  f.ok = true; f.text = std::move(r.body); return f;
}
struct FetchedWorld { bool ok = false; std::string error; json::Value world; Validation validation; std::vector<std::pair<std::string, json::Value>> chunks; std::vector<std::pair<std::string, std::string>> skipped; };
/** Fetch a world and (if load_chunks) each chunk it points at; each chunk is checked against the main record.
 *  A chunk that fails is listed in skipped (chunk id, why): show its doors closed. */
inline FetchedWorld fetch_world(const std::string& ref, const Http& http, bool load_chunks = true, const StoreConfig& cfg = {}) {
  FetchedWorld w; Fetched f = fetch_record(ref, http, cfg);
  if (!f.ok) { w.error = f.error; return w; }
  w.validation = parse_world(f.text, w.world);
  if (!w.validation.ok) { w.error = "not a valid world record"; return w; }
  if (load_chunks) for (auto& c : chunk_refs(w.world)) {
    Fetched cf = fetch_record(c.second, http, cfg);
    if (!cf.ok) { w.skipped.push_back({c.first, cf.error}); continue; }
    json::Value cv;
    try { cv = json::parse(cf.text); } catch (...) { w.skipped.push_back({c.first, "not JSON"}); continue; }
    Validation v = validate_chunk(cv, w.world);
    if (!v.ok) { w.skipped.push_back({c.first, "not a valid chunk"}); continue; }
    w.chunks.push_back({c.first, cv});
  }
  w.ok = true; return w;
}
/** Store bytes (an asset or a record) on Walrus through the publisher. Same bytes, same blob id: uploading again only extends storage. */
inline Uploaded upload(const std::string& bytes, int epochs, const Http& http, const StoreConfig& cfg = {}) {
  Step s = upload_request(epochs, cfg);
  if (!s.ok) { Uploaded u; u.error = s.error; return u; }
  s.request.body = bytes;
  HttpResponse r = http(s.request);
  return upload_answer(r.status, r.body);
}
struct PublishFile { std::string name, bytes; };
/** Publish (again): files in order (assets first, the record last), stored = what you kept from last time (by name).
 *  Uploads new or changed files, re-stores ones ending soon, keeps the rest; returns the new stored list.
 *  If a record names assets by blob id, upload assets first, fill their ids in, then pass the record. */
inline std::pair<bool, std::string> publish_files(const std::vector<PublishFile>& files, std::map<std::string, StoredFile>& stored, long long epoch, int epochs, const Http& http, const StoreConfig& cfg = {}) {
  std::vector<std::pair<std::string, std::string>> hashed;
  for (auto& f : files) hashed.push_back({f.name, sha256_b64url(f.bytes)});
  auto plan = publish_plan(hashed, stored, epoch, cfg);
  for (size_t i = 0; i < plan.size(); i++) {
    if (plan[i].action == "keep") continue;
    Uploaded u = upload(files[i].bytes, epochs, http, cfg);
    if (!u.ok) return {false, files[i].name + ": " + u.error};
    stored[files[i].name] = StoredFile{hashed[i].second, u.ref, u.has_end, u.end_epoch};
  }
  return {true, ""};
}

} // namespace continuum
