#include "arena.hpp"
#include <algorithm>
#include <chrono>
#include <memory>
static std::unique_ptr<skirmish::Arena> arena;
static std::array<skirmish::BotPolicy, 3> runtimePolicies;
static std::array<bool, 3> loadedPolicies{};
static void attachPolicy() {
  const int level = int(arena->difficulty);
  if (loadedPolicies[level])
    for (int id = 1; id < 4; ++id)
      arena->botPolicies[id] = &runtimePolicies[level];
}
static unsigned seed() {
  return unsigned(std::chrono::steady_clock::now().time_since_epoch().count());
}
extern "C" {
void game_reset() {
  arena = std::make_unique<skirmish::Arena>(seed());
  attachPolicy();
}
int game_load_policy(int level, int version, const float *weights, int count) {
  if (level < 0 || level > 2 || version != skirmish::BotPolicy::Version || !weights ||
      count != skirmish::BotPolicy::Weights)
    return 0;
  skirmish::BotPolicy policy;
  std::copy(weights, weights + count, policy.weights.begin());
  if (!policy.valid())
    return 0;
  runtimePolicies[level] = policy;
  loadedPolicies[level] = true;
  return 1;
}
void game_select_map(int map, int level) {
  arena = std::make_unique<skirmish::Arena>(seed(), map, level);
  attachPolicy();
}
int game_configure_match(int theme, int map, int level, int activeMask, int botMask, int teamMask,
                         int gemTrial) {
  auto candidate = std::make_unique<skirmish::Arena>(seed(), map, level);
  if (!candidate->configureMatch(theme, activeMask, botMask, teamMask))
    return 0;
  candidate->gemTrial = gemTrial != 0;
  arena = std::move(candidate);
  attachPolicy();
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
