// Runs the conformance kit against continuum.hpp: sections hash, roll, caps, envelope, world-validate, thing-validate, encounter-validate, chunk-validate, license, layout, model-read.
//   c++ -std=c++17 -O1 -Iinclude tests/conformance.cpp -o run-conformance && ./run-conformance ../../conformance
#include "continuum.hpp"
#include <fstream>
#include <iostream>
#include <sstream>

using namespace continuum;
static std::string dir = "../../conformance";
static json::Value load(const std::string& f) {
  std::ifstream in(dir + "/" + f, std::ios::binary);
  if (!in) throw std::runtime_error("can't read " + dir + "/" + f);
  std::stringstream ss; ss << in.rdbuf();
  return json::parse(ss.str());
}
static int failed = 0;
static void report(const std::string& name, const std::vector<std::pair<std::string, bool>>& res) {
  int pass = 0;
  for (auto& r : res) if (r.second) pass++; else if (failed < 20) std::cout << "  FAIL " << name << ": " << r.first << "\n";
  if (pass != (int)res.size()) failed++;
  std::cout << (pass == (int)res.size() ? "pass  " : "FAIL  ") << name << ": " << pass << "/" << res.size() << "\n";
}
static bool cell_eq(const Cell& c, const json::Value& j) { return c.x == (long long)j["x"].num() && c.y == (long long)j["y"].num(); }
static bool rect_eq(const Rect& r, const json::Value& j, bool named) {
  return (!named || r.place == j["place"].str()) && r.x == (long long)j["x"].num() && r.y == (long long)j["y"].num() &&
         r.w == (long long)j["w"].num() && r.h == (long long)j["h"].num();
}
static bool layout_eq(const Layout& L, const json::Value& e) {
  if (e["layout"].str() != "continuum.layout/0") return false;
  auto& ep = e["places"].items(); if (ep.size() != L.places.size()) return false;
  for (size_t i = 0; i < ep.size(); i++) if (!rect_eq(L.places[i], ep[i], true)) return false;
  auto& pa = e["paths"].items(); if (pa.size() != L.paths.size()) return false;
  for (size_t i = 0; i < pa.size(); i++) {
    if (L.paths[i].from != pa[i]["from"].str() || L.paths[i].to != pa[i]["to"].str()) return false;
    auto& pts = pa[i]["points"].items(); if (pts.size() != L.paths[i].points.size()) return false;
    for (size_t k = 0; k < pts.size(); k++) if (!cell_eq(L.paths[i].points[k], pts[k])) return false;
  }
  auto& th = e["things"].items(); if (th.size() != L.things.size()) return false;
  for (size_t i = 0; i < th.size(); i++) {
    auto& t = L.things[i]; auto& j = th[i];
    if (t.place != j["place"].str() || t.id != j["id"].str() || t.kind != j["kind"].str() || t.as != j["as"].str() || t.is != j["is"].str("")) return false;
    if (t.radius != (long long)j["radius"].num(-1)) return false;
    auto& cs = j["cells"].items(); if (cs.size() != t.cells.size()) return false;
    for (size_t k = 0; k < cs.size(); k++) if (!cell_eq(t.cells[k], cs[k])) return false;
  }
  return rect_eq(L.bounds, e["bounds"], false);
}

static std::string unbase64(const std::string& in) {
  std::string out; int val = 0, bits = -8;
  for (unsigned char c : in) {
    int d = c >= 'A' && c <= 'Z' ? c - 'A' : c >= 'a' && c <= 'z' ? c - 'a' + 26 : c >= '0' && c <= '9' ? c - '0' + 52 : c == '+' ? 62 : c == '/' ? 63 : -1;
    if (d < 0) continue;
    val = ((val << 6) | d) & 0xffffff; bits += 6;
    if (bits >= 0) { out += char((val >> bits) & 0xff); bits -= 8; }
  }
  return out;
}
static bool grid_matches(const VoxelGrid& g, const json::Value& e) {
  std::string text; long long count = 0; std::set<std::string> used;
  for (int y = 0; y < g.sy; y++) for (int z = 0; z < g.sz; z++) for (int x = 0; x < g.sx; x++) {
    uint8_t c = g.at(x, y, z); if (!c) continue;
    std::string hex = hex_color(g.palette[c - 1]);
    text += std::to_string(x) + "," + std::to_string(y) + "," + std::to_string(z) + "," + hex + ";"; count++; used.insert(hex);
  }
  auto& sz = e["size"].items();
  if (sz.size() != 3 || g.sx != (int)sz[0].num() || g.sy != (int)sz[1].num() || g.sz != (int)sz[2].num()) return false;
  if (count != (long long)e["count"].num() || fnv1a32(text) != (uint32_t)e["cells"].num()) return false;
  auto& cs = e["colors"].items(); if (cs.size() != used.size()) return false;
  size_t i = 0; for (auto& u : used) if (cs[i++].str() != u) return false;
  return true;
}

int main(int argc, char** argv) {
  if (argc > 1) dir = argv[1];
  std::vector<std::pair<std::string, bool>> res;
  auto doc_hash = load("cases/hash.json");
  for (auto& c : doc_hash["cases"].items())
    res.push_back({c["name"].str(), fnv1a32(c["input"].str()) == (uint32_t)c["expect"].num()});
  report("hash", res);

  res.clear();
  std::map<std::string, json::Value> worlds;
  auto doc_roll = load("cases/roll.json");
  for (auto& c : doc_roll["cases"].items()) {
    std::string wf = c["input"]["world"].str();
    if (!worlds.count(wf)) worlds[wf] = load(wf);
    bool ok = false;
    try {
      Outcome o = roll(worlds[wf], c["input"]["table"].str(), c["input"]["seed"].str());
      auto& e = c["expect"];
      ok = o.entry == (int)e["entry"].num() && o.nothing == (e["nothing"].type == json::Value::Bool && e["nothing"].b);
      if (e["size"].is_number()) ok = ok && o.has_size && o.size == (long long)e["size"].num();
      else ok = ok && !o.has_size;
      ok = ok && o.variant == e["variant"].str("");
    } catch (std::exception& ex) { ok = false; }
    res.push_back({c["name"].str(), ok});
  }
  report("roll", res);

  auto validate_section = [&](const std::string& section, const std::string& file, auto fn) {
    res.clear();
    auto doc = load(file);
    for (auto& c : doc["cases"].items()) {
      bool ok = false;
      try { ok = fn(c["input"]).ok == c["expect"]["ok"].b; } catch (std::exception& ex) { ok = false; }
      res.push_back({c["name"].str(), ok});
    }
    report(section, res);
  };
  res.clear();
  {
    using L = detail::Limits;
    std::map<std::string, size_t> mine{{"bytes", L::bytes}, {"slug", L::slug}, {"id", L::id}, {"author", L::author}, {"ref", L::ref}, {"hintText", L::hint_text},
      {"palette", L::palette}, {"assets", L::assets}, {"assetName", L::asset_name}, {"places", L::places}, {"thingsPerPlace", L::things_per_place}, {"exitsPerPlace", L::exits_per_place}, {"doors", L::doors},
      {"entriesPerTable", L::entries_per_table}, {"description", L::description}, {"name", L::name}, {"components", L::components}, {"componentBytes", L::component_bytes}};
    auto doc = load("cases/caps.json");
    for (auto& c : doc["cases"].items()) res.push_back({c["name"].str(), mine.count(c["input"].str()) && mine[c["input"].str()] == (size_t)c["expect"].num()});
  }
  report("caps", res);
  validate_section("envelope", "cases/envelope.json", [&](const json::Value& in) { return validate_envelope(load(in["record"].str())); });
  validate_section("world-validate", "cases/world-validate.json", [&](const json::Value& in) { return validate_world(load(in["world"].str())); });
  validate_section("thing-validate", "cases/thing-validate.json", [&](const json::Value& in) { return validate_thing_record(load(in["record"].str())); });
  validate_section("encounter-validate", "cases/encounter-validate.json", [&](const json::Value& in) { return validate_encounter_record(load(in["record"].str())); });
  validate_section("chunk-validate", "cases/chunk-validate.json", [&](const json::Value& in) { return validate_chunk(load(in["record"].str()), load(in["world"].str())); });

  res.clear();
  auto doc_license = load("cases/license.json");
  for (auto& c : doc_license["cases"].items())
    res.push_back({c["name"].str(), is_license(c["input"]) == c["expect"]["valid"].b && reuse_of(c["input"]) == c["expect"]["reuse"].str()});
  report("license", res);

  res.clear();
  auto doc_layout = load("cases/layout.json");
  for (auto& c : doc_layout["cases"].items()) {
    bool ok = false;
    try { ok = layout_eq(layout(c["input"]), c["expect"]); } catch (std::exception& ex) { std::cout << "  " << ex.what() << "\n"; }
    res.push_back({c["name"].str(), ok});
  }
  report("layout", res);

  res.clear();
  auto doc_model = load("cases/model-read.json");
  for (auto& c : doc_model["cases"].items()) {
    bool ok = false;
    try {
      auto& in = c["input"];
      ModelRead r = c["group"].str() == "vox" ? read_vox(unbase64(in["vox"].str()), in["up"].str("y")) : glb_to_voxels(unbase64(in["glb"].str()), in["cell_m"].num());
      bool want = c["expect"]["ok"].b;
      ok = r.ok == want && (!want || grid_matches(r.grid, c["expect"]));
      if (!ok) std::cout << "  got " << (r.ok ? "ok" : r.error) << "\n";
    } catch (std::exception& ex) { std::cout << "  " << ex.what() << "\n"; }
    res.push_back({c["name"].str(), ok});
  }
  report("model-read", res);
  return failed ? 1 : 0;
}
