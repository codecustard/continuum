#pragma once
#include "sculpt.hpp"
#include "world.hpp"
#include <functional>
#include <map>
#include <string>
#include <vector>

struct Game {
  World world;
  std::vector<Sculpture> sculptures;     // made by the player this session
  std::string player = "ada";
};
using Command = std::function<void(Game&, const std::vector<std::string>& args)>;
std::map<std::string, Command>& commands();
void registerCommands();
