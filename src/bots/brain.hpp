#pragma once
#include <array>

namespace skirmish {
// The bot planner finds every safe route and scores candidate destinations and
// "bomb here now" with two small neural heads. Their weights are the part that
// is learned offline (tools/bot-training); everything else is rules.
enum MoveFeature {
  MoveBias,
  MoveDistance,      // steps to the destination / 10
  MoveCrates,        // crates a bomb placed there would break / 4
  MoveEnemiesInLine, // opponents in that bomb's blast lines / 3
  MoveTraps,         // opponents with no escape if bombed from there / 3
  MovePowerUp,       // a useful power-up lies there
  MoveOpenness,      // open neighbours / 4
  MoveRoom,          // tiles reachable within three steps / 12
  MoveEnemyDistance, // nearest opponent / 10
  MoveLateRefuge,    // round phase x distance from where the final hazard ends
  MoveHazardNear,    // final-hazard tiles within two steps / 8
  MoveHazardFar,     // distance to the nearest final-hazard tile / 10
  MoveCommitment,    // the destination chosen last time
  MoveBacktrack,     // first step returns to the previous tile
  MovePower,         // own upgrades collected, 0-1
  MoveRivals,        // opponents still alive / 3
  MoveExposure,      // opponents who could bomb us in there with no way out / 3
  MoveSqueeze,       // share of opponents' safe tiles a bomb there would remove
  MoveFeatures
};
enum BombFeature {
  BombBias,
  BombCrates,     // crates the blast would break / 4
  BombEnemies,    // opponents in the blast lines / 3
  BombTraps,      // opponents left without an escape / 3
  BombSlack,      // spare time on the best escape route / fuse
  BombActive,     // own bombs already ticking / capacity
  BombPhase,      // round time / round limit
  BombEnemyNear,  // nearest opponent / 10
  BombEscapes,    // safe tiles still reachable afterwards / 20
  BombChains,     // other bombs this one would set off / 2
  BombCratesLeft, // crates left on the map / 40
  BombPower,      // own upgrades collected, 0-1
  BombRivals,     // opponents still alive / 3
  BombSqueeze,    // share of opponents' safe tiles this bomb removes
  BombFeatures
};
// score = linear . f + sum_h out[h] * tanh(hidden[h] . f + bias[h])
constexpr int BrainHidden = 4;
template <int N> struct BrainHead {
  std::array<float, N> linear{};
  std::array<std::array<float, N>, BrainHidden> hidden{};
  std::array<float, BrainHidden> bias{}, out{};
  float operator()(const std::array<float, N> &f) const;
};
struct BotBrain {
  BrainHead<MoveFeatures> move;
  BrainHead<BombFeatures> bomb;
};

// Hand-tuned starting point for training and the benchmark reference.
inline constexpr BotBrain StarterBrain{
    {{0.f, -1.f, 1.2f, 2.f, 4.f, 3.f, .4f, .8f, -.3f, -.5f, -1.5f, .5f, .6f, -.8f}},
    {{-.6f, 1.5f, 2.f, 6.f, .5f, -1.f, 0.f, -.2f, .8f, .3f, 0.f}}};
} // namespace skirmish

#include "trained_brain.hpp" // TrainedBrain, written by the trainer.
