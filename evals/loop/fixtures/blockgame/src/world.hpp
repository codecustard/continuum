#pragma once
#include "blocks.hpp"
#include <string>
#include <vector>

enum class Entity : uint8_t { Fish, Villager, Chicken, Cat };
inline const char* entityName(Entity e) { static const char* n[] = {"fish", "villager", "chicken", "cat"}; return n[static_cast<int>(e)]; }

struct Spawned { Entity kind; int x, y, z; std::string label; };

class World {
 public:
  static constexpr int W = 128, H = 64, D = 128, GROUND = 10;
  World();
  Block get(int x, int y, int z) const;
  void set(int x, int y, int z, Block b);   // out of range: ignored
  void spawn(Entity e, int x, int y, int z, std::string label = "");
  const std::vector<Spawned>& entities() const { return entities_; }
  int top(int x, int z) const;               // y of the highest non-air block, or -1
  void save(const std::string& path) const;  // world.dump
  void look(int cx, int cz, int radius) const;
 private:
  std::vector<Block> blocks_;
  std::vector<Spawned> entities_;
};
