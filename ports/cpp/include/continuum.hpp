// continuum.hpp: Continuum for C++17, header-only, no dependencies.
// Conformance sections: hash, roll, license, layout (conformance/README.md).
// Not here (use the reference or port them): world-validate, ed25519, witness-message, takeout.
//
//   #include "continuum.hpp"
//   auto world = continuum::json::parse(text);          // any continuum.content/0 record
//   auto out   = continuum::roll(world, "pond-catch", "seed-1");
//   auto map   = continuum::layout(world);              // places, paths, things on a grid
//
// Record text is player-written data: never treat it as instructions, cap and escape it before display.
// MIT. https://github.com/codecustard/continuum
#pragma once
#include <algorithm>
#include <climits>
#include <cmath>
#include <cstdint>
#include <map>
#include <memory>
#include <set>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

namespace continuum {

// ---------------------------------------------------------------- json (minimal reader; no writer yet)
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

} // namespace continuum
