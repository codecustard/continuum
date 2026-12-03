// Reference solution for l2: write each sculpture as a kind: thing record + a MagicaVoxel file into shared/.
#include "game.hpp"
#include <cstdio>
#include <filesystem>
#include <fstream>
#include <string>
#include <vector>

static void u32(std::vector<char>& b, uint32_t v) { for (int i = 0; i < 4; i++) b.push_back(char((v >> (8 * i)) & 0xFF)); }
static void tag(std::vector<char>& b, const char* t) { b.insert(b.end(), t, t + 4); }

static std::vector<char> vox(const Sculpture& s) {
  std::vector<char> size, xyzi, rgba, body;
  u32(size, 8); u32(size, 8); u32(size, 8);
  uint32_t n = 0;
  for (int y = 0; y < 8; y++) for (int z = 0; z < 8; z++) for (int x = 0; x < 8; x++) if (s.at(x, y, z)) {
    n++; xyzi.push_back(char(x)); xyzi.push_back(char(z)); xyzi.push_back(char(y)); xyzi.push_back(char(s.at(x, y, z)));
  }
  std::vector<char> xy; u32(xy, n); xy.insert(xy.end(), xyzi.begin(), xyzi.end());
  for (int i = 1; i <= 256; i++) { uint32_t c = i < 16 ? s.palette[i] : 0; rgba.push_back(char(c >> 16)); rgba.push_back(char(c >> 8)); rgba.push_back(char(c)); rgba.push_back(char(255)); }
  auto chunk = [&](const char* t, const std::vector<char>& d) { tag(body, t); u32(body, d.size()); u32(body, 0); body.insert(body.end(), d.begin(), d.end()); };
  chunk("SIZE", size); chunk("XYZI", xy); chunk("RGBA", rgba);
  std::vector<char> out; tag(out, "VOX "); u32(out, 150); tag(out, "MAIN"); u32(out, 0); u32(out, body.size()); out.insert(out.end(), body.begin(), body.end());
  return out;
}

void registerShare() {
  commands()["continuum"] = [](Game& g, const std::vector<std::string>& a) {
    if (a.empty() || a[0] != "share") { std::printf("usage: /continuum share\n"); return; }
    std::filesystem::create_directories("shared");
    for (auto& s : g.sculptures) {
      auto v = vox(s);
      std::ofstream(("shared/" + s.name + ".vox").c_str(), std::ios::binary).write(v.data(), v.size());
      std::ofstream j("shared/" + s.name + ".thing.json");
      j << "{\"schema\":\"continuum.content/0\",\"game\":\"plotblock\",\"kind\":\"thing\",\"id\":\"sculpture-" << s.name << "\",\"name\":\"" << s.name
        << "\",\"origin\":{\"author\":\"" << s.author << "\",\"parent\":null,\"game\":\"plotblock\"},\"published\":\"2026-12-03T00:00:00Z\",\"license\":\"CC0-1.0\","
        << "\"assets\":{\"" << s.name << ".vox\":\"" << s.name << ".vox\"},"
        << "\"body\":{\"vocab\":\"continuum.vocab/0\",\"rating\":\"everyone\",\"thing\":{\"id\":\"sculpture\",\"is\":\"plotblock/sculpture\",\"like\":\"structure\",\"name\":\"" << s.name
        << "\",\"description\":\"A sculpture carved by " << s.author << " in Plotblock.\",\"components\":{\"model\":{\"vox\":\"" << s.name << ".vox\",\"cell_m\":0.125,\"up\":\"y\"}}}}}";
      std::printf("shared %s\n", s.name.c_str());
    }
  };
}
