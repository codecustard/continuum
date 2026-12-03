#include "game.hpp"
#include <cstdio>
#include <sstream>

int main(int argc, char** argv) {
  registerCommands();
  Game g;
  for (int i = 1; i < argc; i++) {
    std::istringstream in(argv[i][0] == '/' ? argv[i] + 1 : argv[i]);
    std::string name, w; std::vector<std::string> args;
    in >> name; while (in >> w) args.push_back(w);
    auto it = commands().find(name);
    if (it == commands().end()) { std::printf("unknown command /%s\n", name.c_str()); return 1; }
    it->second(g, args);
  }
  g.world.save("world.dump");
  return 0;
}
