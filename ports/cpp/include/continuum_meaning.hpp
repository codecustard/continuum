// continuum_meaning.hpp: what a place or thing says it is, read the same way as packages/world meaning()
// and the Godot/C# libraries (conformance section `meaning`). Use it before you draw: a tunnel gets rock.
//   #include "continuum_meaning.hpp"
//   auto m = continuum::meaning(place);            // or meaning(thing), meaning(place, &world)
//   if (m.setting == "underground") ...            // underground indoor outdoor water sky unknown
// Rules: docs/world.md#what-a-place-or-thing-is. Word lists: continuum_meaning_data.hpp (generated). Presentation only.
// MIT. https://github.com/codecustard/continuum
#pragma once
#include "continuum.hpp"
#include "continuum_meaning_data.hpp"

namespace continuum {

struct Meaning {
  std::string setting = "unknown";
  int lit = -1;                    // 1 lit, 0 dark, -1 can't tell
  bool night = false;
  std::vector<std::string> props;  // sorted
  std::string like;                // empty: none
  std::string size_class;          // empty: none
  std::vector<std::string> suggests; // behavior words (behaviors.json), sorted
};

namespace meaning_detail {
struct Lists {
  json::Value d;
  std::map<std::string, std::string> setting_of, adj_of, size_of, noun_size;
  static void index(const json::Value& lists, std::map<std::string, std::string>& m) {
    for (auto& kv : lists.fields())
      for (auto& w : kv.second.items()) m.emplace(w.str(), kv.first);
  }
  Lists() : d(json::parse(MEANING_DATA)) {
    index(d["settings"], setting_of); index(d["adjectives"], adj_of); index(d["sizes"], size_of); if (d["size_by_noun"].is_object()) index(d["size_by_noun"], noun_size);
  }
  bool in(const char* list, const std::string& w) const {
    for (auto& x : d[list].items()) if (x.str() == w) return true;
    return false;
  }
};
inline const Lists& lists() { static const Lists L; return L; }
inline std::string find(const std::map<std::string, std::string>& m, const std::string& w) { auto p = m.find(w); return p == m.end() ? "" : p->second; }
inline int encl(const std::string& s) { return int(lists().d["enclosure"][s].num(0)); }

inline std::vector<std::string> words(const json::Value& v, size_t cap) {
  std::vector<std::string> out;
  if (!v.is_string()) return out;
  std::string cur;
  for (unsigned char c : v.str()) {
    if (out.size() >= cap) break;
    if (c >= 'A' && c <= 'Z') c = char(c + 32);
    if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) cur += char(c);
    else if (!cur.empty()) { out.push_back(cur); cur.clear(); }
  }
  if (!cur.empty() && out.size() < cap) out.push_back(cur);
  return out;
}

inline std::string container(const std::vector<std::string>& ws) {
  auto& L = lists();
  for (size_t i = 0; i < ws.size(); i++) {
    if (!L.in("containers", ws[i])) continue;
    size_t j = i + 1;
    if (j < ws.size() && L.in("articles", ws[j])) j++;
    std::string target;
    if (j < ws.size()) target = find(L.setting_of, ws[j]);
    if (target.empty() && j + 1 < ws.size()) target = find(L.setting_of, ws[j + 1]);
    if (!target.empty() && encl(target) > 0) return target;
  }
  return "";
}

inline std::string size_from_component(const json::Value& c) {
  if (!c.is_object()) return "";
  const auto& v = c["value"]; const auto& u = c["unit"];
  if (!v.is_number() || !std::isfinite(v.num()) || v.num() < 0 || !u.is_string()) return "";
  double per = u.str() == "mm" ? 0.001 : u.str() == "cm" ? 0.01 : u.str() == "m" ? 1 : u.str() == "km" ? 1000 : -1;
  if (per < 0) return "";
  double m = v.num() * per;
  return m < 0.1 ? "tiny" : m < 0.5 ? "small" : m < 2 ? "medium" : m < 10 ? "large" : "huge";
}
} // namespace meaning_detail

/// A place, or a thing (anything with a string `is`). `world` (a world record) only adds night words from its name.
inline Meaning meaning(const json::Value& item, const json::Value* world = nullptr) {
  using namespace meaning_detail;
  auto& L = lists(); auto& D = L.d;
  Meaning out;
  bool thing = item["is"].is_string();
  auto cap = [&](const char* k) { return size_t(D["caps"][k].num()); };
  auto N = words(item["name"], cap("name_words")), Dw = words(item["description"], cap("description_words"));
  std::vector<std::string> extra;
  if (!thing) {
    const auto& ts = item["things"].items();
    for (size_t k = 0; k < ts.size() && k < cap("things"); k++) {
      if (!ts[k].is_object()) continue;
      for (auto& w : words(ts[k]["name"], cap("thing_words"))) extra.push_back(w);
      for (auto& w : words(ts[k]["description"], cap("thing_words"))) extra.push_back(w);
    }
  }
  const auto& l = item["like"];
  if (!thing) { if (l.is_string() && D["places"].get(l.str())) out.like = l.str(); }
  else if (l.is_string() && L.in("nouns", l.str())) out.like = l.str();
  else if (L.in("nouns", item["is"].str())) out.like = item["is"].str();

  std::vector<std::string> nd(N); nd.insert(nd.end(), Dw.begin(), Dw.end());
  std::string adj;
  for (auto& w : nd) if (!(adj = find(L.adj_of, w)).empty()) break;
  if (!thing && !out.like.empty()) out.setting = D["places"][out.like].str();
  else if (!adj.empty()) out.setting = adj;
  else {
    std::string head;
    for (auto& w : N) { auto s = find(L.setting_of, w); if (!s.empty()) head = s; }
    std::string box = container(N);
    if (box.empty()) box = container(Dw);
    if (!head.empty()) out.setting = !box.empty() && encl(box) > encl(head) ? box : head;
    else if (!box.empty()) out.setting = box;
    else {
      std::map<std::string, int> count; int best = 0;
      for (auto& w : Dw) { auto s = find(L.setting_of, w); if (s == "sky") s = "outdoor"; if (!s.empty()) best = std::max(best, ++count[s]); }
      if (best > 0) for (auto& s : D["tie_order"].items()) if (count[s.str()] == best) { out.setting = s.str(); break; }
    }
  }

  std::vector<std::string> all(nd); all.insert(all.end(), extra.begin(), extra.end());
  if (!out.like.empty()) all.push_back(out.like);
  auto any = [&](const std::vector<std::string>& ws, const char* list) { for (auto& w : ws) if (L.in(list, w)) return true; return false; };
  std::vector<std::string> keys;
  for (auto& kv : D["props"].fields()) keys.push_back(kv.first);
  std::sort(keys.begin(), keys.end());
  for (auto& p : keys)
    for (auto& w : D["props"][p].items())
      if (std::find(all.begin(), all.end(), w.str()) != all.end()) { out.props.push_back(p); break; }
  out.night = any(all, "night") || (world && any(words((*world)["name"], cap("name_words")), "night"));
  if (any(all, "light")) out.lit = 1;
  else if (any(all, "dark") || out.night) out.lit = 0;
  else if (out.setting == "underground") out.lit = 0;
  else if (out.setting != "unknown") out.lit = 1;

  const auto& sz = item["size"];
  std::string comp = thing ? size_from_component(item["components"]["size"]) : "";
  if (sz.is_string() && D["sizes"].get(sz.str())) out.size_class = sz.str();
  else if (!comp.empty()) out.size_class = comp;
  else {
    // a size word before another word is an adjective ("giant rat"): one step from the usual size;
    // as the last word ("a giant") it is the size itself. Name first, then description.
    // the usual size: of a noun we know ("golem" large, "rat" small), else of its like
    auto noun_base = [&](const std::vector<std::string>& ws) -> std::string {
      for (auto& w : ws) {
        std::string s = find(L.noun_size, w);
        if (s.empty() && w.size() > 1 && w.back() == 's') s = find(L.noun_size, w.substr(0, w.size() - 1));
        if (!s.empty()) return s;
      }
      return "";
    };
    std::string base = noun_base(N);
    if (base.empty()) base = noun_base(Dw);
    if (base.empty()) base = out.like.empty() ? "" : D["size_by_like"][out.like].str();
    std::vector<std::string> order;
    for (auto& x : D["size_order"].items()) order.push_back(x.str());
    auto at = [&](const std::string& s) { return int(std::find(order.begin(), order.end(), s) - order.begin()); };
    for (auto* Lp : {&N, &Dw}) {
      auto& Lw = *Lp;
      size_t i = 0;
      while (i < Lw.size() && find(L.size_of, Lw[i]).empty()) i++;
      if (i == Lw.size()) continue;
      std::string own = find(L.size_of, Lw[i]);
      if (i == Lw.size() - 1) out.size_class = own;
      else {
        int b = at(base.empty() ? "medium" : base);
        int k = std::max(b - 1, std::min(b + 1, at(own)));
        out.size_class = order[k];
      }
      break;
    }
    if (out.size_class.empty()) out.size_class = base;
  }
  // behavior words: a word's `from` matches a word, or like:/size:/setting:/prop: of this note
  std::set<std::string> bkeys(all.begin(), all.end());
  if (!out.like.empty()) bkeys.insert("like:" + out.like);
  if (!out.size_class.empty()) bkeys.insert("size:" + out.size_class);
  bkeys.insert("setting:" + out.setting);
  for (auto& p : out.props) bkeys.insert("prop:" + p);
  std::vector<std::string> names;
  for (auto& kv : D["behaviors"].fields()) names.push_back(kv.first);
  std::sort(names.begin(), names.end());
  for (auto& b : names)
    for (auto& f : D["behaviors"][b].items())
      if (bkeys.count(f.str())) { out.suggests.push_back(b); break; }
  return out;
}

} // namespace continuum
