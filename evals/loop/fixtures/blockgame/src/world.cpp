#include "world.hpp"
#include <cstdio>
#include <fstream>

World::World() : blocks_(W * H * D, Block::Air) {
  for (int x = 0; x < W; x++) for (int z = 0; z < D; z++) {
    for (int y = 0; y < GROUND; y++) set(x, y, z, y < GROUND - 3 ? Block::Stone : Block::Dirt);
    set(x, GROUND, z, Block::Grass);
  }
}
Block World::get(int x, int y, int z) const {
  if (x < 0 || y < 0 || z < 0 || x >= W || y >= H || z >= D) return Block::Air;
  return blocks_[(y * D + z) * W + x];
}
void World::set(int x, int y, int z, Block b) {
  if (x < 0 || y < 0 || z < 0 || x >= W || y >= H || z >= D) return;
  blocks_[(y * D + z) * W + x] = b;
}
void World::spawn(Entity e, int x, int y, int z, std::string label) { entities_.push_back({e, x, y, z, std::move(label)}); }
int World::top(int x, int z) const { for (int y = H - 1; y >= 0; y--) if (get(x, y, z) != Block::Air) return y; return -1; }
void World::save(const std::string& path) const {
  std::ofstream o(path);
  for (int y = 0; y < H; y++) for (int z = 0; z < D; z++) for (int x = 0; x < W; x++) {
    Block b = get(x, y, z);
    if (b != Block::Air && !(y < GROUND) && !(y == GROUND && b == Block::Grass)) o << x << ' ' << y << ' ' << z << ' ' << blockName(b) << '\n';
  }
  for (auto& e : entities_) o << "entity " << e.x << ' ' << e.y << ' ' << e.z << ' ' << entityName(e.kind) << (e.label.empty() ? "" : " " + e.label) << '\n';
}
void World::look(int cx, int cz, int r) const {
  for (int z = cz - r; z <= cz + r; z++) {
    std::string row;
    for (int x = cx - r; x <= cx + r; x++) {
      Block b = get(x, top(x, z), z);
      char c = '.';
      switch (b) {
        case Block::Water: c = '~'; break; case Block::OakPlanks: c = '#'; break; case Block::Lantern: case Block::Torch: c = '!'; break;
        case Block::Sapling: case Block::OakLeaves: case Block::Flower: case Block::TallGrass: case Block::Reeds: case Block::LilyPad: c = '*'; break;
        case Block::Stone: case Block::Gravel: c = 'o'; break; case Block::Bench: c = 'h'; break; case Block::SignPost: c = '?'; break;
        case Block::Sand: c = ','; break; case Block::Grass: c = ' '; break; default: c = '+';
      }
      for (auto& e : entities_) if (e.x == x && e.z == z) c = e.kind == Entity::Fish ? 'f' : '@';
      row += c;
    }
    std::printf("%s\n", row.c_str());
  }
}
