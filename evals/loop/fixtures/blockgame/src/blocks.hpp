#pragma once
#include <cstdint>
#include <string>

enum class Block : uint8_t {
  Air, Grass, Dirt, Stone, Sand, Water, Gravel,
  OakLog, OakLeaves, OakPlanks, Fence, Lantern, Torch, Sapling, Flower, TallGrass, LilyPad, Reeds,
  Bench, SignPost, Chest, Glass, Brick, Snow, Ice,
};

inline const char* blockName(Block b) {
  static const char* names[] = {"air", "grass", "dirt", "stone", "sand", "water", "gravel",
    "oak_log", "oak_leaves", "oak_planks", "fence", "lantern", "torch", "sapling", "flower", "tall_grass", "lily_pad", "reeds",
    "bench", "sign_post", "chest", "glass", "brick", "snow", "ice"};
  return names[static_cast<int>(b)];
}
