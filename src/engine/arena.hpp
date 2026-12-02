#pragma once
#include "../bots/brain.hpp"
#include <array>
#include <functional>
#include <map>
#include <random>
#include <string>
#include <vector>
namespace skirmish {
constexpr int Width = 15, Height = 13;
constexpr double SimulationStep = 1.0 / 120;
constexpr double Fuse = 2.5, FireDuration = .65, Confirmation = 1, HazardStart = 80,
                 RoundLimit = 140;
// Dunes: a blast summons a sandworm with WormChance. It tunnels in from the
// arena edge it starts from (WormApproach per tile, at least WormDelay), then
// crosses three tiles through the blast centre, WormStep per tile.
constexpr double WormChance = .33, WormDelay = .7, WormApproach = .1, WormStep = .2;
// The surfaced body is WormBody tiles long (as drawn); a crossed tile is deadly
// from when the head reaches its middle until the tail has left it.
constexpr double WormBody = 2.3;
enum Tile { Floor, Solid, Fragile, Void, Hazard };
// Big is 11 x 9 playable tiles, Small 9 x 7; both are centred in the grid.
enum class Layout { Big, Small };
enum class Theme { Volcano, Jungle, Ice, Lab, Classic, Desert };
constexpr int ThemeCount = 6;
// Bot skill in percent: 100 is the trained bot with human-like reactions,
// 110 its fastest and error-free form, 0 a slow and clumsy beginner.
constexpr int MaxBotSkill = 110, DefaultBotSkill = 60;
constexpr double SandboxRespawn = 1.5;
// Standing still longer than this before the hazard counts as idling.
constexpr double IdleLimit = 5;
// Bots: how strongly the rules steer toward attacking positions (lining up
// blasts on opponents, trapping them, squeezing their escape routes, closing
// in), on top of the learned brain; and how long a bot may loiter around one
// spot before the hazard before it has to move on. Tuned on 1008 rounds: more
// eliminations and half the idling for a few points of win rate.
constexpr double DefaultBotAggression = 1, BotPatience = 4;
enum Power { Speed, Range, Capacity };
struct Player {
  int id;
  double x, y, previousX = 0, previousY = 0;
  double inputX = 0, inputY = 0;
  double travelX = 0, travelY = 0, momentum = 0;
  int deathX = -1, deathY = -1;
  int blastX = -1, blastY = -1;
  int botTargetX = -1, botTargetY = -1, botPreviousCell = -1;
  double nextBombAt = 0;
  int botGoal = -1;
  int eliminatedBy = -1, eliminations = 0;
  int lethalBombOwner = -1, lethalBombId = -1;
  int bombsPlaced = 0, cratesDestroyed = 0, upgradesCollected = 0;
  bool selfEliminated = false;
  double eliminatedAt = -1;
  bool alive = true, frozen = false;
  double stillFor = 0, breakIce = 0, blastShieldUntil = 0;
  // Seconds around the current spot (anchor) and seconds idled past IdleLimit.
  double idleFor = 0, idleOverLimit = 0, anchorX = 0, anchorY = 0;
  double nextThink = 0, speed = 6.25;
  int range = 2, capacity = 1;
};
struct Bomb {
  int id, owner, x, y, range;
  double at;
  std::array<bool, 4> passable{};
  int portalExit = -1;
  int movedBy = -1; // Future kick/push mechanics record the player here.
};
struct FireDamage {
  int bombId, owner, instigator, rootBomb, x, y;
  double ignitedAt, expires;
};
struct Worm {
  std::array<int, 3> cells; // in travel order; -1 outside the arena
  int direction, instigator;
  double born; // the blast that summoned it
  double at;   // the head reaches cells[i] at at + i * WormStep
  // When cells[i] is deadly: [start, end) in seconds.
  std::array<double, 2> window(int i) const {
    return {at + (i - .5) * WormStep, at + (i + .5 + WormBody) * WormStep};
  }
};
struct Pickup {
  int x, y;
  Power kind;
};
struct Result {
  int winner = -1;
  bool matchOver = false;
  int matchWinner = -1;
};
// Wildgrove temple mechanisms. A one-way door opens only while someone stands
// next to it on its trigger side, so it can be passed in one direction.
struct Door {
  int cell, trigger;
};
struct SpikeTrap {
  int cell;
  double offset;
};
enum class SpikeState { Down, Rising, Raised };
class Arena {
  std::mt19937 rng;
  double random();
  bool canOccupy(int id, double x, double y) const;
  void step(double dt, bool enableBots);
  // Map mechanisms, implemented in maps.cpp.
  void placeCrates();
  void dropPowerup(int cell);
  void buildTemple();
  void placeGates(const char *const *quadrant);
  void updateDoors();
  void spreadFlood();
  void submerge(int cell);
  bool holdIce(Player &p, bool driven, double dt);
  void carryOnConveyor(Player &p, double dt);
  void updateFreezing(Player &p, double startX, double startY, double dt);
  void transportLab(double dt);
  // Where each bomb moves at the next belt step (-1 if it stays), in bombs order.
  std::vector<int> beltTargets() const;
  void collapseCrackedIce();
  void spawn(Player &p);
  void moveWorms();
  int wormKiller(int cell) const;
  void consumeHazards();
  bool resolveGemTrial();

public:
  std::array<std::array<Tile, Width>, Height> grid{};
  std::array<Player, 4> players{};
  std::array<int, 4> scores{};
  // Slot 0 remains human in the game; the headless evaluator can control it.
  std::array<bool, 4> botControlled{{false, true, true, true}};
  // Per-seat bot weights and skill; the trainer swaps these to compare bots.
  std::array<const BotBrain *, 4> brains{
      {&TrainedBrain, &TrainedBrain, &TrainedBrain, &TrainedBrain}};
  std::array<int, 4> botSkill{{DefaultBotSkill, DefaultBotSkill, DefaultBotSkill, DefaultBotSkill}};
  double botAggression = DefaultBotAggression, botPatience = BotPatience;
  void setBotSkill(int percent);
  std::vector<Bomb> bombs;
  std::vector<Worm> worms;
  std::vector<Pickup> pickups;
  std::map<int, double> fire;
  std::map<int, std::vector<FireDamage>> fireDamage;
  std::map<int, int> fireOwners;
  std::map<int, std::array<int, 2>> fireSources;
  struct HazardCell {
    int cell;
    double at;
  };
  Layout layout = Layout::Big;
  // Tiles of void around the layout's outer ring (the rim or Volcano's shore).
  int inset() const { return layout == Layout::Small ? 2 : 1; }
  Theme theme = Theme::Volcano;
  std::array<bool, 4> participating{{true, true, true, true}};
  std::array<int, 4> teams{{0, 1, 2, 3}};
  bool teamMode = false;
  std::array<int, Width * Height> conveyors{};
  std::array<unsigned char, Width * Height> iceHits{};
  std::vector<std::array<int, 2>> portals;
  std::array<int, 4> playerPortalExit{{-1, -1, -1, -1}};
  int portalDestination(int cell) const;
  double nextConveyorAt = .65;
  std::vector<Door> doors;
  std::vector<SpikeTrap> spikes;
  SpikeState spikeState(const SpikeTrap &trap) const;
  bool spikesRaised(int cell) const;
  // Poison water spreads from the temple through open floor one step at a time.
  double nextFloodAt = HazardStart;
  bool floodFront(int x, int y) const;
  int avalancheDirection = 0;
  bool gemTrial = false;
  int gemCell = -1;
  bool configureMatch(int themeId, int activeMask, int botMask, int teamMask);

  // Sandbox: one human, optional bots, no round end. The eliminated respawn
  // after SandboxRespawn; tiles, upgrades and the clock can be changed live.
  bool sandbox = false;
  std::array<bool, 4> invincible{};
  bool configureSandbox(int themeId);
  bool setTile(int x, int y, Tile tile);
  bool adjustPower(int id, Power kind, int delta);
  bool setBot(int id, bool present);
  void jumpTo(double target);

  std::vector<HazardCell> hazardCells;
  double warningDuration() const;
  // Changes whenever terrain changes; each arena starts at its own epoch so a
  // renderer never mistakes a new arena's terrain for an earlier one.
  unsigned terrainRevision = 0;
  static unsigned terrainEpoch();
  int round = 0, nextId = 1, consumed = 0, confirmId = -1;
  // Seconds to stop from base speed; increase for slippery surfaces.
  double coastDuration = .045;
  double time = 0, confirmAt = 0;
  bool ended = false;
  Result result;
  explicit Arena(unsigned seed = 1, int map = -1, int skill = DefaultBotSkill)
      : rng(seed), layout(static_cast<Layout>(map == 1 ? 1 : 0)) {
    setBotSkill(skill);
    terrainRevision = terrainEpoch();
    resetRound();
  }
  void resetRound();
  Tile tile(int x, int y) const;
  void sitOutRound(int id);
  void disconnectPlayer(int id);
  bool move(int id, double dx, double dy);
  bool place(int id);
  std::vector<int> blastCells(const Bomb &) const;
  bool insideTemple(double x, double y) const;
  bool observed(int observer, double x, double y) const;
  // Seconds from now until a trap's spikes are next raised and lowered again.
  std::array<double, 2> spikeWindow(const SpikeTrap &trap) const;
  bool hasHazardEscape(int id) const;
  void bots();
  float attackMove(const std::array<float, MoveFeatures> &f) const;
  void tick(double dt, bool enableBots = true, const std::function<void()> &onHazardStart = {});
  void finish(int winner);
  std::string json(bool includeGrid = true) const;
};
} // namespace skirmish
