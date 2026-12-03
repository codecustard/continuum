#pragma once
#include <array>
#include <cstdint>
#include <string>

// A player's carving: 8x8x8 voxels, 0 = empty, else a palette index (1..15).
struct Sculpture {
  std::string name, author;
  std::array<uint8_t, 8 * 8 * 8> voxels{};
  std::array<uint32_t, 16> palette{};  // 0xRRGGBB
  uint8_t& at(int x, int y, int z) { return voxels[(y * 8 + z) * 8 + x]; }
  uint8_t at(int x, int y, int z) const { return voxels[(y * 8 + z) * 8 + x]; }
};
// Each voxel is 1/8 of a block; a block is 1 metre.
inline constexpr float kSculptVoxelMetres = 0.125f;
