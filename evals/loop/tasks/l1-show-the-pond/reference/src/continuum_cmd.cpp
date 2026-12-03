// Reference solution for l1: lay the pond out with continuum.layout/0, build it in blocks, write build.json.
#include "continuum.hpp"
#include "game.hpp"
#include <cstdio>
#include <fstream>
#include <sstream>

static std::string slurp(const std::string& p) { std::ifstream f(p); std::stringstream s; s << f.rdbuf(); return s.str(); }

static Block blockFor(const std::string& as) {
  if (as == "structure") return Block::OakPlanks;
  if (as == "plant") return Block::Sapling;
  if (as == "rock") return Block::Stone;
  if (as == "light") return Block::Lantern;
  if (as == "seat") return Block::Bench;
  if (as == "sign") return Block::SignPost;
  if (as == "path") return Block::Gravel;
  if (as == "container") return Block::Chest;
  if (as == "door") return Block::Fence;
  return Block::Brick;  // marker
}

void registerContinuum() {
  commands()["continuum"] = [](Game& g, const std::vector<std::string>& a) {
    std::string what = a.empty() ? "pond" : a[0];
    auto world = continuum::json::parse(slurp("continuum/" + what + ".world.json"));
    auto L = continuum::layout(world);
    const long long ox = World::W / 2 - L.bounds.w / 2 - L.bounds.x, oz = World::D / 2 - L.bounds.h / 2 - L.bounds.y;
    const int G = World::GROUND;
    for (auto& p : L.paths) for (size_t i = 1; i < p.points.size(); i++) {
      auto s = p.points[i - 1], e = p.points[i];
      for (long long x = std::min(s.x, e.x); x <= std::max(s.x, e.x); x++)
        for (long long y = std::min(s.y, e.y); y <= std::max(s.y, e.y); y++) g.world.set(x + ox, G, y + oz, Block::Gravel);
    }
    std::ostringstream rep;
    rep << "{\"report\":\"continuum.build/0\",\"places\":[";
    for (size_t i = 0; i < L.places.size(); i++) rep << (i ? "," : "") << '"' << L.places[i].place << '"';
    rep << "],\"parts\":[";
    bool first = true;
    for (auto& t : L.things) {
      if (t.radius >= 0) {
        const auto& r = *std::find_if(L.places.begin(), L.places.end(), [&](auto& q) { return q.place == t.place; });
        auto c = t.cells[0];
        for (long long dy = -t.radius; dy <= t.radius; dy++) for (long long dx = -t.radius; dx <= t.radius; dx++) {
          long long x = c.x + dx, y = c.y + dy;
          if (dx * dx + dy * dy > t.radius * t.radius || x < r.x || x >= r.x + r.w || y < r.y || y >= r.y + r.h) continue;
          g.world.set(x + ox, G, y + oz, t.as == "water" ? Block::Water : Block::Sand);
          g.world.set(x + ox, G - 1, y + oz, t.as == "water" ? Block::Water : Block::Dirt);
        }
      } else {
        for (auto& c : t.cells) {
          if (t.as == "creature") g.world.spawn(Entity::Fish, c.x + ox, G, c.y + oz, t.id);
          else if (t.as == "npc") g.world.spawn(Entity::Villager, c.x + ox, G + 1, c.y + oz, t.id);
          else if (t.as == "structure") g.world.set(c.x + ox, G, c.y + oz, Block::OakPlanks);
          else g.world.set(c.x + ox, G + 1, c.y + oz, blockFor(t.as));
        }
      }
      rep << (first ? "" : ",") << "{\"id\":\"" << t.id << "\",\"place\":\"" << t.place << "\",\"cells\":[";
      for (size_t i = 0; i < t.cells.size(); i++) rep << (i ? "," : "") << "{\"x\":" << t.cells[i].x + ox << ",\"y\":" << t.cells[i].y + oz << "}";
      rep << "]}";
      first = false;
    }
    rep << "],\"exits\":[";
    first = true;
    for (auto& p : L.paths) { rep << (first ? "" : ",") << "[\"" << p.from << "\",\"" << p.to << "\"]"; first = false; }
    rep << "]}";
    std::ofstream("build.json") << rep.str();
    std::printf("built %s: %zu places, %zu parts\n", what.c_str(), L.places.size(), L.things.size());
  };
}
