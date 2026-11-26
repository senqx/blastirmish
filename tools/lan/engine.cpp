#include "arena.hpp"
#include <iostream>
#include <memory>
#include <sstream>
using namespace skirmish;
int main() {
  std::unique_ptr<Arena> arena;
  std::string line;
  while (std::getline(std::cin, line)) {
    std::istringstream in(line);
    std::string command;
    in >> command;
    bool ok = true;
    if (command == "start") {
      unsigned seed;
      int theme, layout, level, active, bots, teams;
      if (!(in >> seed >> theme >> layout >> level >> active >> bots >> teams))
        ok = false;
      else {
        int gemTrial = 0;
        in >> gemTrial;
        auto candidate = std::make_unique<Arena>(seed, layout, level);
        if (candidate->configureMatch(theme, active, bots, teams)) {
          candidate->gemTrial = gemTrial != 0;
          arena = std::move(candidate);
        } else
          ok = false;
      }
    } else if (command == "tick") {
      double dt;
      if (!(in >> dt) || dt < 0 || dt > .1)
        ok = false;
      else if (arena)
        arena->tick(dt);
    } else if (command == "move") {
      int id;
      double x, y;
      if (!(in >> id >> x >> y) || !arena)
        ok = false;
      else
        ok = arena->move(id, x, y);
    } else if (command == "bomb") {
      int id;
      if (!(in >> id) || !arena)
        ok = false;
      else
        ok = arena->place(id);
    } else if (command == "out") {
      int id;
      if (!(in >> id) || id < 0 || id > 3 || !arena)
        ok = false;
      else {
        auto &p = arena->players[id];
        arena->participating[id] = false;
        p.alive = false;
        p.deathX = int(p.x + .5);
        p.deathY = int(p.y + .5);
        p.eliminatedAt = arena->time;
      }
    } else if (command == "next") {
      if (!arena || !arena->ended || arena->result.matchOver)
        ok = false;
      else
        arena->resetRound();
    } else if (command != "state")
      ok = false;
    std::cout << "{\"ok\":" << (ok ? "true" : "false")
              << ",\"state\":" << (arena ? arena->json() : "null") << "}\n"
              << std::flush;
  }
}
