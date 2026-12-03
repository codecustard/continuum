#include "game.hpp"
#include <cstdio>

std::map<std::string, Command>& commands() { static std::map<std::string, Command> c; return c; }

void registerCommands() {
  auto& c = commands();
  c["help"] = [](Game&, const std::vector<std::string>&) {
    for (auto& [name, _] : commands()) std::printf("/%s\n", name.c_str());
  };
  c["flatten"] = [](Game& g, const std::vector<std::string>&) {
    for (int x = 0; x < World::W; x++) for (int z = 0; z < World::D; z++) for (int y = World::GROUND + 1; y < World::H; y++) g.world.set(x, y, z, Block::Air);
  };
  c["look"] = [](Game& g, const std::vector<std::string>& a) {
    int r = a.size() > 0 ? std::stoi(a[0]) : 32;
    g.world.look(64, 64, r);
  };
  c["sculpt"] = [](Game& g, const std::vector<std::string>& a) {
    // "/sculpt demo": a small red-roofed lighthouse
    Sculpture s; s.name = a.size() > 0 ? a[0] : "untitled"; s.author = g.player;
    s.palette[1] = 0xF2F2F2; s.palette[2] = 0xD23A2A; s.palette[3] = 0xF2C14B;
    for (int y = 0; y < 6; y++) for (int x = 2; x < 6; x++) for (int z = 2; z < 6; z++) s.at(x, y, z) = (y % 2) ? 2 : 1;
    s.at(3, 6, 3) = s.at(4, 6, 4) = 3;
    for (int x = 3; x < 5; x++) for (int z = 3; z < 5; z++) s.at(x, 7, z) = 2;
    g.sculptures.push_back(s);
    std::printf("sculpted \"%s\"\n", s.name.c_str());
  };
}
