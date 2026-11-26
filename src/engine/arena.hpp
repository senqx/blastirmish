#pragma once
#include "../bots/policy.hpp"
#include "../bots/trained.hpp"
#include <array>
#include <map>
#include <random>
#include <string>
#include <vector>
namespace skirmish {
constexpr int Width = 15, Height = 13;
constexpr double SimulationStep = 1.0 / 120;
constexpr double Fuse = 2.5, FireDuration = .65, Confirmation = 1, HazardStart = 100,
                 RoundLimit = 160;
enum Tile { Floor, Solid, Fragile, Void, Hazard };
enum class Layout { Big, Small, Open };
enum class Theme { Volcano, Jungle, Ice, Lab };
enum class Difficulty { Easy, Normal, Hard };
enum Power { Speed, Range, Capacity };
struct Player {
  int id;
  double x, y, previousX = 0, previousY = 0;
  double inputX = 0, inputY = 0;
  double travelX = 0, travelY = 0, momentum = 0;
  int deathX = -1, deathY = -1;
  int blastX = -1, blastY = -1;
  int botTargetX = -1, botTargetY = -1, botPreviousCell = -1;
  double nextBombAt = 0, botGoalUntil = 0;
  int botGoal = -1;
  int eliminatedBy = -1, eliminations = 0;
  int lethalBombOwner = -1, lethalBombId = -1;
  int bombsPlaced = 0, cratesDestroyed = 0, upgradesCollected = 0;
  bool selfEliminated = false;
  double eliminatedAt = -1;
  bool alive = true, frozen = false;
  double stillFor = 0, breakIce = 0, blastShieldUntil = 0;
  double nextThink = 0, speed = 6.25;
  int range = 3, capacity = 1;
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
struct Pickup {
  int x, y;
  Power kind;
};
struct Result {
  int winner = -1;
  bool matchOver = false;
  int matchWinner = -1;
};
// Wildgrove temple mechanisms.
enum class DoorKind { Timed, Plate, Sensor };
struct Door {
  int cell;
  DoorKind kind;
  int trigger = -1; // Plate or sensor cell; doors open only from that side.
  bool open = false;
  double toggleAt = 0, openUntil = 0;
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
  void buildTemple();
  void updateDoors();
  void spreadFlood();
  void submerge(int cell);
  bool holdIce(Player &p, bool driven, double dt);
  void carryOnConveyor(Player &p, double dt);
  void updateFreezing(Player &p, double startX, double startY, double dt);
  void transportLab(double dt);
  void collapseCrackedIce();
  void consumeHazards();
  bool resolveGemTrial();

public:
  std::array<std::array<Tile, Width>, Height> grid{};
  std::array<Player, 4> players{};
  std::array<int, 4> scores{};
  // Slot 0 remains human in the game; the headless evaluator can control it.
  std::array<bool, 4> botControlled{{false, true, true, true}};
  std::array<const BotPolicy *, 4> botPolicies{};
  std::array<int, 4> botLevels{{-1, -1, -1, -1}};
  BotPolicy::Observation botObservation(int id, int x, int y, int distance) const;
  std::array<float, BotTopology::Inputs> botContext(int id) const;
  std::vector<Bomb> bombs;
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
  Difficulty difficulty = Difficulty::Normal;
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
  int windDirection = 0;
  bool gemTrial = false;
  int gemCell = -1;
  double windStrength() const;
  bool configureMatch(int themeId, int activeMask, int botMask, int teamMask);

  std::vector<HazardCell> hazardCells;
  double warningDuration() const;
  unsigned terrainRevision = 0;
  int round = 0, nextId = 1, consumed = 0, confirmId = -1;
  // Seconds to stop from base speed; increase for slippery surfaces.
  double coastDuration = .045;
  double time = 0, confirmAt = 0;
  bool ended = false;
  Result result;
  explicit Arena(unsigned seed = 1, int map = -1, int level = 1)
      : rng(seed), layout(static_cast<Layout>(map >= 0 && map < 3 ? map : 0)),
        difficulty(static_cast<Difficulty>(level >= 0 && level < 3 ? level : 1)) {
    if (TrainedBotsAccepted && TrainedBotPolicies[int(difficulty)].valid())
      for (int id = 1; id < 4; ++id)
        botPolicies[id] = &TrainedBotPolicies[int(difficulty)];
    resetRound();
  }
  void resetRound();
  Tile tile(int x, int y) const;
  bool move(int id, double dx, double dy);
  bool place(int id);
  std::vector<int> blastCells(const Bomb &) const;
  bool insideTemple(double x, double y) const;
  bool observed(int observer, double x, double y) const;
  double danger(int x, int y, int observer = -1) const;
  void bots();
  void tick(double dt, bool enableBots = true);
  void finish(int winner);
  std::string json() const;
};
} // namespace skirmish
