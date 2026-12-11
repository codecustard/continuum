// Publishing helpers: a thing record that validates, and .vox / .glb files a reader can open.
//   c++ -std=c++17 -Iinclude tests/write.cpp -o write-test && ./write-test [out-dir]
// With out-dir it also writes thing.json, thing.vox and thing.glb there, to open in other tools.
#include "continuum.hpp"
#include "continuum_feed.hpp"
#include <fstream>
#include <iostream>
#include <iterator>

using namespace continuum;
static int failures = 0;
static void check(bool ok, const std::string& what) {
  std::cout << (ok ? "ok   " : "FAIL ") << what << "\n";
  if (!ok) failures++;
}
static uint32_t u32(const std::string& s, size_t at) {
  uint32_t v = 0; for (int i = 3; i >= 0; i--) v = (v << 8) | uint8_t(s[at + i]); return v;
}

int main(int argc, char** argv) {
  // A 4 x 6 x 2 grid: a column of colour 1 with a cap of colour 2.
  VoxelGrid g; g.sx = 4; g.sy = 6; g.sz = 2; g.cells.assign(4 * 6 * 2, 0); g.palette = {0xea6969, 0xc8c8cb};
  auto set = [&](int x, int y, int z, uint8_t c) { g.cells[(size_t(y) * g.sz + z) * g.sx + x] = c; };
  for (int y = 0; y < 5; y++) set(1, y, 0, 1);
  set(1, 5, 0, 2); set(2, 5, 1, 2);
  check(g.valid(), "grid is valid");

  std::string vox = write_vox(g);
  check(vox.compare(0, 4, "VOX ") == 0 && u32(vox, 4) == 150, "vox: magic and version 150");
  check(vox.compare(8, 4, "MAIN") == 0 && u32(vox, 16) == vox.size() - 20, "vox: MAIN holds the rest of the file");
  // SIZE is Z up: (sx, sz, sy)
  check(vox.compare(20, 4, "SIZE") == 0 && u32(vox, 32) == 4 && u32(vox, 36) == 2 && u32(vox, 40) == 6, "vox: SIZE written Z up");
  check(vox.compare(44, 4, "XYZI") == 0 && u32(vox, 56) == 7, "vox: 7 voxels");
  // first voxel: (1, 0, 0) -> (x 1, y sz-1-0 = 1, z 0), colour 1
  check(uint8_t(vox[60]) == 1 && uint8_t(vox[61]) == 1 && uint8_t(vox[62]) == 0 && uint8_t(vox[63]) == 1, "vox: (x, y, z) -> (x, sz-1-z, y)");
  size_t rgba = 60 + 7 * 4;
  check(vox.compare(rgba, 4, "RGBA") == 0 && uint8_t(vox[rgba + 12]) == 0xea && uint8_t(vox[rgba + 15]) == 255, "vox: palette entry 0 is colour 1");
  check(vox.size() == rgba + 12 + 1024, "vox: 256 palette entries");

  std::string glb = write_glb(g, 0.03125f);
  check(glb.compare(0, 4, "glTF") == 0 && u32(glb, 4) == 2 && u32(glb, 8) == glb.size(), "glb: magic, version 2, length");
  uint32_t jlen = u32(glb, 12);
  check(glb.compare(16, 4, "JSON") == 0 && jlen % 4 == 0, "glb: JSON chunk, 4-byte aligned");
  auto gl = json::parse(glb.substr(20, jlen));
  auto& accs = gl["accessors"].items();
  check(gl["asset"]["version"].str() == "2.0" && accs.size() == 4, "glb: glTF 2.0 with 4 accessors");
  size_t bin = 20 + jlen;
  check(glb.compare(bin + 4, 4, std::string("BIN\0", 4)) == 0 && u32(glb, bin) == gl["buffers"].items()[0]["byteLength"].num() + (4 - size_t(gl["buffers"].items()[0]["byteLength"].num()) % 4) % 4, "glb: BIN chunk holds the buffer");
  // outside faces: the column touches the cap at (1,5,0); (2,5,1) is diagonal to it, so it's a free cube
  // column 5 cubes + cap: 6 cubes in a line = 6*4 + 2 = 26 faces; plus a lone cube = 6 -> 32 faces
  check(accs[3]["count"].num() == 32 * 6 && accs[0]["count"].num() == 32 * 4, "glb: 32 outside faces");
  check(accs[0]["min"].items()[1].num() == 0 && std::fabs(accs[0]["max"].items()[1].num() - 6 * 0.03125) < 1e-6, "glb: stands on y = 0, 6 cells tall");
  check(std::fabs(accs[0]["min"].items()[0].num() - (-1 * 0.03125)) < 1e-6, "glb: centred across (origin at the middle of the bottom)");
  check(write_glb(VoxelGrid{}, 1).empty() && write_vox(VoxelGrid{}).empty(), "empty or invalid grid: no file");

  // reading back what we wrote: same voxels (glb is cut to the box of its voxels)
  auto rv = read_vox(vox, "z");
  check(rv.ok && rv.grid.sx == 4 && rv.grid.sy == 6 && rv.grid.sz == 2 && rv.grid.cells == g.cells && rv.grid.palette[0] == 0xea6969, "read_vox(write_vox) gives the grid back");
  auto rg = glb_to_voxels(glb, 0.03125);
  bool same = rg.ok && rg.grid.sx == 2 && rg.grid.sy == 6 && rg.grid.sz == 2;
  for (int y = 0; same && y < 6; y++) for (int z = 0; z < 2; z++) for (int x = 0; x < 2; x++) {
    uint8_t a = g.at(x + 1, y, z), b = rg.grid.at(x, y, z);
    if (bool(a) != bool(b) || (a && g.palette[a - 1] != rg.grid.palette[b - 1])) same = false;
  }
  check(same, "glb_to_voxels(write_glb) gives the voxels back");
  check(!read_vox("not a vox").ok && !glb_to_voxels(vox, 0.1).ok, "wrong file type: an error, not a crash");

  ThingSpec s;
  s.game = "hiili"; s.id = "s-0123456789ab"; s.name = "Little \"lighthouse\""; s.author = "p-dfe0d1ca9dd9";
  s.published = rfc3339_utc(1764663219); s.license = "CC0-1.0";
  s.is = "hiili/sculpture"; s.like = "structure"; s.description = "A sculpture in red wool and stone, 19 cm tall.";
  s.palette = {hex_color(0xea6969), hex_color(0xc8c8cb)}; s.style = "voxel sculpture";
  s.components.push_back({"model", json::Object{{"glb", "sculpture.glb"}, {"vox", "sculpture.vox"}, {"cell_m", 0.03125}, {"up", "z"}}});
  s.components.push_back({"size", json::Object{{"value", 19}, {"unit", "cm"}}});
  s.assets = {{"sculpture.glb", "sculpture.glb"}, {"sculpture.vox", "sculpture.vox"}};
  auto rec = make_thing_record(s);
  check(rec["published"].str() == "2025-12-02T08:13:39Z", "rfc3339_utc");
  auto v = validate_thing_record(rec);
  for (auto& e : v.errors) std::cout << "     " << e.path << ": " << e.message << "\n";
  check(v.ok, "make_thing_record passes thing-validate");
  check(rec["origin"]["parent"].is_null() && !rec["origin"].get("supersedes"), "original: parent null, no supersedes");
  std::string text = json::stringify(rec);  // also published below
  auto back = json::parse(text);
  check(json::stringify(back) == text && back["name"].str() == s.name, "stringify round-trips (escaped quotes)");
  check(validate_envelope(back).ok, "envelope passes");
  check(json::stringify(json::Value(json::Object{{"a", 0.03125}, {"b", "x\n"}})) == "{\"a\":0.03125,\"b\":\"x\\u000a\"}", "compact, numbers as JavaScript writes them");

  { // reading an encounter: the Sugar vs. Ants example (6 waves, a boss in the last)
    std::ifstream in("../../examples/encounters/sugar-vs-ants.encounter.json", std::ios::binary);
    std::string t((std::istreambuf_iterator<char>(in)), std::istreambuf_iterator<char>());
    auto e = json::parse(t);
    auto ev = validate_encounter_record(e);
    auto waves = encounter_waves(e);
    bool boss = false; for (auto& s : waves.back()) boss = boss || s.boss;
    check(ev.ok && waves.size() == 6 && boss && !waves[0].empty() && waves[0][0].count >= 1 && !waves[0][0].like.empty(), "encounter: Sugar vs. Ants reads as 6 waves, a boss in the last");
  }

  { // fetch and publish through a fake HTTP function (the game's own HTTP code goes here)
    std::string blobW = std::string(43, 'W'), blobC = std::string(43, 'C');
    auto world = json::Object{{"schema", "continuum.content/0"}, {"game", "demo"}, {"kind", "world"}, {"id", "w"}, {"name", "W"},
      {"origin", json::Object{{"author", "a"}, {"parent", nullptr}, {"game", "demo"}}}, {"published", "2026-12-08T00:00:00Z"},
      {"body", json::Object{{"world", "continuum.world/0"}, {"vocab", "continuum.vocab/0"}, {"description", "A test."}, {"rating", "everyone"},
        {"places", json::Array{json::Object{{"id", "a"}, {"name", "A"}, {"description", "A."}, {"size", "small"}, {"exits", json::Array{json::Object{{"to", "far:b"}, {"description", "On."}}}}}}},
        {"doors", json::Array{json::Object{{"id", "d"}, {"place", "a"}, {"description", "In."}}}},
        {"chunks", json::Array{json::Object{{"id", "far"}, {"ref", "walrus:" + blobC}, {"description", "Far."}, {"places", json::Array{"b"}}}}}}}};
    auto chunk = json::Object{{"schema", "continuum.content/0"}, {"game", "demo"}, {"kind", "world"}, {"id", "w#far"}, {"name", "W far"},
      {"origin", json::Object{{"author", "a"}, {"parent", nullptr}, {"game", "demo"}}}, {"published", "2026-12-08T00:00:00Z"},
      {"body", json::Object{{"world", "continuum.world/0"}, {"vocab", "continuum.vocab/0"}, {"chunk", "far"},
        {"places", json::Array{json::Object{{"id", "b"}, {"name", "B"}, {"description", "B."}, {"size", "small"}, {"exits", json::Array{json::Object{{"to", "a"}, {"description", "Back."}}}}}}}}}};
    int uploads = 0;
    Http http = [&](const HttpRequest& r) -> HttpResponse {
      if (r.method == "POST") return {200, "{\"data\":{\"object\":{\"asMoveObject\":{\"contents\":{\"json\":{\"blob_id\":\"" + blobW + "\"}}}}}}"};
      if (r.url.find(blobW) != std::string::npos) return {200, json::stringify(world)};
      if (r.url.find(blobC) != std::string::npos) return {200, json::stringify(chunk)};
      if (r.method == "PUT") { uploads++; std::string id = sha256_b64url(r.body); return {200, "{\"newlyCreated\":{\"blobObject\":{\"blobId\":\"" + id + "\",\"storage\":{\"endEpoch\":659}}}}"}; }
      return {404, ""};
    };
    auto fw = fetch_world("sui:0x1980", http);
    for (auto& e : fw.validation.errors) std::cout << "     " << e.path << ": " << e.message << "\n";
    check(fw.ok && fw.chunks.size() == 1 && fw.skipped.empty() && fw.world["id"].str() == "w", "fetch_world: sui ContentRef -> walrus record, plus its chunk");
    check(!fetch_record("walrus:" + std::string(43, 'x'), http).ok && !fetch_record("file.json", http).ok, "fetch_record: 404 and bad refs fail");
    std::map<std::string, StoredFile> stored;
    std::vector<PublishFile> pf{{"thing.vox", vox}, {"thing.json", text}};
    auto p1 = publish_files(pf, stored, 606, 53, http);
    auto p2 = publish_files(pf, stored, 606, 53, http);
    check(p1.first && p2.first && uploads == 2 && stored["thing.vox"].ref.size() == 50 && stored["thing.vox"].end_epoch == 659, "publish_files: uploads twice, then nothing changed");
    auto p3 = publish_files(pf, stored, 655, 53, http);
    check(p3.first && uploads == 4, "publish_files: re-stores when the end is near");
    check(sha256_b64url("abc") == "ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0", "sha256_b64url");
  }

  { // server mode: sign an envelope, check it as a relay would (draft 0010)
    std::string seed(32, '\x05');
    json::Value list(json::Object{{"schema", "continuum.place/0"}, {"place", "suikoi/world:the-pond"}, {"servers", json::Array{json::Object{{"name", "mmo"}, {"key", b64url_encode(ed25519_public_key(seed))}}}}});
    auto e = make_server_envelope("suikoi/world:the-pond", "mmo", 4, "2026-12-09T20:00:00Z", "{\"t\":\"join\",\"visitors\":[\"wave\"]}", seed);
    check(check_server_envelope(e, list, 3).ok && check_server_envelope(e, list, 3).t == "join", "server envelope: signed here, accepted as a relay checks");
    check(check_server_envelope(e, list, 4).error == "replay", "server envelope: same counter again is a replay");
    check(visitor_rules(json::parse("[\"wave\",\"wave\",\"Bad Verb\",\"fish\"]")).size() == 2 && home_server("p1@mmo") == "mmo" && player_address("P1", "mmo").empty(), "visitor rules, addresses");
  }

  {  // write_feed: own records by relative path with sha256; other games' records skipped; non-records ignored
    namespace fs = std::filesystem;
    auto d = fs::temp_directory_path() / "continuum-feed-test";
    fs::remove_all(d); fs::create_directories(d / "mob-a");
    std::string rec = "{\"schema\":\"continuum.content/0\",\"game\":\"feedtest\",\"kind\":\"thing\",\"id\":\"a\"}";
    std::ofstream(d / "mob-a" / "record.json", std::ios::binary) << rec;
    std::ofstream(d / "other.json", std::ios::binary) << "{\"schema\":\"continuum.content/0\",\"game\":\"not-mine\"}";
    std::ofstream(d / "notes.json", std::ios::binary) << "{\"just\":\"notes\"}";
    auto fr = write_feed(d.string(), "Me", "feedtest");
    std::ifstream in(d / "feed.json"); std::stringstream ss; ss << in.rdbuf();
    auto feed = json::parse(ss.str());
    check(fr.ok && fr.records == 1 && fr.skipped.size() == 1, "write_feed: own records only");
    check(feed["feed"].str() == "continuum.feed/0" && feed["records"].items()[0]["url"].str() == "mob-a/record.json" && feed["records"].items()[0]["hash"].str() == "sha256-" + sha256_b64url(rec), "write_feed: relative url and sha256");
    fs::remove_all(d);
  }

  if (argc > 1) {
    std::string dir = argv[1];
    std::ofstream(dir + "/thing.json", std::ios::binary) << text;
    std::ofstream(dir + "/thing.vox", std::ios::binary) << vox;
    std::ofstream(dir + "/thing.glb", std::ios::binary) << glb;
  }
  std::cout << (failures ? "FAILED " + std::to_string(failures) : std::string("ALL OK")) << "\n";
  return failures ? 1 : 0;
}
