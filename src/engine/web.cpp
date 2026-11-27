#include "arena.hpp"
#include <algorithm>
#include <chrono>
#include <memory>
static std::unique_ptr<skirmish::Arena> arena;
static unsigned seed() {
  return unsigned(std::chrono::steady_clock::now().time_since_epoch().count());
}
extern "C" {
void game_reset() {
  arena = std::make_unique<skirmish::Arena>(seed());
}
// `skill` is the bot skill percentage, 0-110.
void game_select_map(int map, int skill) {
  arena = std::make_unique<skirmish::Arena>(seed(), map, skill);
}
int game_configure_match(int theme, int map, int skill, int activeMask, int botMask, int teamMask,
                         int gemTrial) {
  auto candidate = std::make_unique<skirmish::Arena>(seed(), map, skill);
  if (!candidate->configureMatch(theme, activeMask, botMask, teamMask))
    return 0;
  candidate->gemTrial = gemTrial != 0;
  arena = std::move(candidate);
  return 1;
}
void game_next() {
  if (arena && arena->ended && !arena->result.matchOver)
    arena->resetRound();
}
int game_move(int id, double dx, double dy) {
  return arena && arena->move(id, dx, dy);
}
int game_place(int id) {
  return arena && arena->place(id);
}
void game_tick(double dt) {
  if (arena)
    arena->tick(dt);
}
const char *game_state() {
  static std::string text;
  if (!arena)
    game_reset();
  text = arena->json();
  return text.c_str();
}
}
