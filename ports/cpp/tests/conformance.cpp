// Runs the conformance kit against continuum.hpp (+ continuum_meaning.hpp): sections hash, roll, caps, envelope, world-validate, thing-validate, encounter-validate, chunk-validate, credit, place-like, picture, license, layout, meaning, model-read, store, ed25519, witness-message, server-relay.
//   c++ -std=c++17 -O1 -Iinclude tests/conformance.cpp -o run-conformance && ./run-conformance ../../conformance
#include "continuum.hpp"
#include "continuum_meaning.hpp"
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
  validate_section("credit", "cases/credit.json", [&](const json::Value& in) { return validate_thing_record(in["record"]); });
  res.clear();
  auto doc_pl = load("cases/place-like.json");
  for (auto& c : doc_pl["cases"].items()) {
    auto& rec = c["input"]["record"];
    bool ok = validate_world(rec).ok == c["expect"]["ok"].b;
    auto& pls = rec["body"]["places"].items(); auto& want = c["expect"]["settings"].items();
    ok = ok && pls.size() == want.size();
    for (size_t i = 0; ok && i < pls.size(); i++) ok = place_setting(pls[i]) == (want[i].is_null() ? "" : want[i].str());
    res.push_back({c["name"].str(), ok});
  }
  report("place-like", res);
  res.clear();
  auto doc_pic = load("cases/picture.json");
  for (auto& c : doc_pic["cases"].items()) {
    auto r = validate_thing_record(load(c["input"]["record"].str()));
    bool usable = true; for (auto& w : r.warnings) if (w.path.find("[\"picture\"]") != std::string::npos) usable = false;
    res.push_back({c["name"].str(), r.ok == c["expect"]["ok"].b && usable == c["expect"]["picture_usable"].b});
  }
  report("picture", res);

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
  auto doc_meaning = load("cases/meaning.json");
  for (auto& c : doc_meaning["cases"].items()) {
    const auto& in = c["input"];
    auto m = in["world"].is_object() ? meaning(in["item"], &in["world"]) : meaning(in["item"]);
    bool ok = true;
    for (auto& kv : c["expect"].fields()) {
      const auto& k = kv.first; const auto& v = kv.second;
      if (k == "setting") ok = ok && m.setting == v.str();
      else if (k == "lit") ok = ok && m.lit == (v.is_null() ? -1 : v.b ? 1 : 0);
      else if (k == "night") ok = ok && m.night == v.b;
      else if (k == "like") ok = ok && m.like == v.str("");
      else if (k == "size_class") ok = ok && m.size_class == v.str("");
      else if (k == "props") { std::vector<std::string> want; for (auto& p : v.items()) want.push_back(p.str()); ok = ok && m.props == want; }
      else if (k == "suggests") { std::vector<std::string> want; for (auto& p : v.items()) want.push_back(p.str()); ok = ok && m.suggests == want; }
      else ok = false;
    }
    res.push_back({c["name"].str(), ok});
  }
  report("meaning", res);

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

  res.clear();
  auto doc_store = load("cases/store.json");
  for (auto& c : doc_store["cases"].items()) {
    bool ok = false;
    try {
      auto& in = c["input"]; auto& e = c["expect"]; std::string g = c["group"].str();
      StoreConfig cfg; auto& cj = in["config"];
      if (cj.is_object()) {
        if (cj["aggregator"].is_string()) cfg.aggregator = cj["aggregator"].s;
        if (cj["publisher"].is_string()) cfg.publisher = cj["publisher"].s;
        if (cj["graphql"].is_string()) cfg.graphql = cj["graphql"].s;
        if (cj["renewWithin"].is_number()) cfg.renew_within = (int)cj["renewWithin"].n;
      }
      bool want = !(e.is_object() && e.get("ok") && e["ok"].type == json::Value::Bool && !e["ok"].b);
      if (g == "ref-request") {
        Step s = in["ref"].is_string() ? ref_request(in["ref"].s, cfg) : Step{};
        ok = s.ok == want && (!want || (s.step == e["step"].str() && s.request.method == e["method"].str() && s.request.url == e["url"].str() && s.request.body == e["body"].str("") &&
             s.request.headers.size() == e["headers"].fields().size()));
        if (ok && want) for (auto& h : s.request.headers) ok = ok && e["headers"][h.first].str() == h.second;
      } else if (g == "sui-answer") { RefFound r = sui_blob(in.str()); ok = r.ok == want && (!want || r.ref == e["ref"].str()); }
      else if (g == "record-answer") { ok = record_answer((int)in["status"].num(), (size_t)in["bytes"].num()).ok == want; }
      else if (g == "chunks") {
        auto cr = chunk_refs(in); auto& ex = e.items(); ok = cr.size() == ex.size();
        for (size_t i = 0; ok && i < cr.size(); i++) ok = cr[i].first == ex[i]["id"].str() && cr[i].second == ex[i]["ref"].str();
      } else if (g == "upload-request") { Step s = upload_request(in["epochs"].num(), cfg); ok = s.ok == want && (!want || (s.request.method == e["method"].str() && s.request.url == e["url"].str())); }
      else if (g == "upload-answer") {
        Uploaded u = upload_answer((int)in["status"].num(), in["answer"].str());
        ok = u.ok == want && (!want || (u.ref == e["ref"].str() && u.blob_id == e["blobId"].str() && u.fresh == e["fresh"].b && (e["endEpoch"].is_null() ? !u.has_end : (u.has_end && u.end_epoch == (long long)e["endEpoch"].num()))));
      } else if (g == "plan") {
        std::vector<std::pair<std::string, std::string>> files; std::map<std::string, StoredFile> stored;
        for (auto& f : in["files"].items()) files.push_back({f["name"].str(), f["sha256"].str()});
        for (auto& kv : in["stored"].fields()) { StoredFile sf; sf.sha256 = kv.second["sha256"].str(); sf.ref = kv.second["ref"].str(); if (detail::is_int(kv.second["endEpoch"])) { sf.has_end = true; sf.end_epoch = (long long)kv.second["endEpoch"].n; } stored[kv.first] = sf; }
        auto p = publish_plan(files, stored, (long long)in["epoch"].num(), cfg); auto& ex = e.items(); ok = p.size() == ex.size();
        for (size_t i = 0; ok && i < p.size(); i++) ok = p[i].name == ex[i]["name"].str() && p[i].action == ex[i]["action"].str();
      } else if (g == "supersede") {
        Superseded s = supersede(in["next"], in["previous"], in["ref"].str());
        ok = s.ok == want && (!want || json::stringify(s.record["origin"]) == json::stringify(e["origin"]));
      } else if (g == "sha256") { ok = sha256_b64url(in.str()) == e.str(); }
      if (!ok) std::cout << "  store/" << g << "\n";
    } catch (std::exception& ex) { std::cout << "  " << ex.what() << "\n"; }
    res.push_back({c["name"].str(), ok});
  }
  report("store", res);

  auto unhex = [](const std::string& h) { std::string o; for (size_t i = 0; i + 1 < h.size(); i += 2) o += char(std::stoi(h.substr(i, 2), nullptr, 16)); return o; };
  res.clear();
  auto doc_ed = load("cases/ed25519.json");
  for (auto& c : doc_ed["cases"].items()) {
    auto& in = c["input"];
    res.push_back({c["name"].str(), ed25519_verify(unhex(in["pub"].str()), unhex(in["msg"].str()), unhex(in["sig"].str())) == c["expect"].b});
  }
  report("ed25519", res);
  res.clear();
  auto doc_wm = load("cases/witness-message.json");
  for (auto& c : doc_wm["cases"].items()) {
    auto& in = c["input"];
    res.push_back({c["name"].str(), witness_message(in["world"].str(), in["handle"].str(), in["verb"].str(), in["target"].str(""), in["seed"].str(), in["at"].str()) == c["expect"].str()});
  }
  report("witness-message", res);
  res.clear();
  {
    auto doc = load("cases/server-relay.json");
    for (auto& c : doc["cases"].items()) {
      bool ok = false;
      try {
        auto& in = c["input"]; auto& e = c["expect"]; std::string g = c["group"].str();
        if (g == "message") ok = server_message(in["place"].str(), in["from"].str(), (long long)in["n"].num(), in["at"].str(), in["body"].str()) == e.str();
        else if (g == "envelope") { auto r = check_server_envelope(in["envelope"], doc["place"], in["last_n"].is_number() ? (long long)in["last_n"].n : -1); ok = r.ok == e["ok"].b && (r.ok ? r.t == e["t"].str() : r.error == e["error"].str()); }
        else if (g == "visitor") ok = visitor_action(visitor_rules(in["rules"]), in["message"]) == e.str();
        else if (g == "address") ok = player_address(in["id"].str(), in["server"].str()) == (e.is_null() ? "" : e.str());
        else if (g == "home") ok = home_server(in.str()) == (e.is_null() ? "" : e.str());
        else if (g == "join") { double now = 0; unix_time(in["now"].str(), now); std::string r = check_join(in["body"], in["at"].str(), in["nonce"].str(), now, in["legacy"].type == json::Value::Bool && in["legacy"].b); ok = (r.empty() == e["ok"].b) && (r.empty() || r == e["error"].str()); }
        else if (g == "travel") { std::vector<std::string> opens; for (auto& o : in["opens"].items()) opens.push_back(o.str()); ok = can_travel(in["link"], opens) == e.b; }
        else if (g == "same-roll") {
          auto w = load(in["world"].str()); ok = true;
          for (size_t i = 0; i < in["servers"].items().size(); i++) { auto o = roll(w, in["table"].str(), in["seed"].str()); ok = ok && o.entry == (int)e["entry"].num() && (e["size"].is_number() ? o.has_size && o.size == (long long)e["size"].num() : !o.has_size); }
        }
      } catch (std::exception& ex) { std::cout << "  " << ex.what() << "\n"; }
      res.push_back({c["name"].str(), ok});
    }
  }
  report("server-relay", res);
  return failed ? 1 : 0;
}
