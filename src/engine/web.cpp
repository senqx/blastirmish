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
int game_sandbox(int theme, int map) {
  auto candidate = std::make_unique<skirmish::Arena>(seed(), map);
  if (!candidate->configureSandbox(theme))
    return 0;
  arena = std::move(candidate);
  return 1;
}
int game_set_tile(int x, int y, int tile) {
  return arena && tile >= 0 && tile <= skirmish::Void &&
         arena->setTile(x, y, static_cast<skirmish::Tile>(tile));
}
int game_adjust_power(int id, int kind, int delta) {
  return arena && kind >= 0 && kind <= 2 &&
         arena->adjustPower(id, static_cast<skirmish::Power>(kind), delta);
}
int game_set_bot(int id, int present) {
  return arena && arena->setBot(id, present != 0);
}
int game_set_invincible(int id, int on) {
  if (!arena || !arena->sandbox || id < 0 || id > 3)
    return 0;
  arena->invincible[id] = on != 0;
  return 1;
}
void game_jump_to(double time) {
  if (arena)
    arena->jumpTo(time);
}
void game_restart() {
  if (arena && arena->sandbox)
    arena->resetRound();
}
void game_out(int id) {
  if (arena) arena->disconnectPlayer(id);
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
const char *game_state(double knownTerrainRevision) {
  static std::string text;
  if (!arena)
    game_reset();
  text = arena->json(knownTerrainRevision != arena->terrainRevision);
  return text.c_str();
}
}
