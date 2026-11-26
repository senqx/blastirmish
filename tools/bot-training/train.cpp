#include "arena.hpp"
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <numeric>
#include <random>
#include <set>
#include <stdexcept>
#include <thread>
using namespace skirmish;
namespace fs = std::filesystem;
using Clock = std::chrono::steady_clock;
static bool ordinaryStage = false, winsOnly = false, scoreFirst = false;
struct Score {
  double reward = 0, survival = 0, simulatedSeconds = 0, winningSecondsLeft = 0, movement = 0;
  int wins = 0, draws = 0, games = 0, deaths = 0, kills = 0, pickups = 0, missed = 0, trapped = 0,
      reversals = 0, placed = 0, crates = 0, suicides = 0;
  Score &operator+=(const Score &s) {
    reward += s.reward;
    winningSecondsLeft += s.winningSecondsLeft;
    survival += s.survival;
    movement += s.movement;
    simulatedSeconds += s.simulatedSeconds;
    wins += s.wins;
    draws += s.draws;
    games += s.games;
    deaths += s.deaths;
    kills += s.kills;
    placed += s.placed;
    crates += s.crates;
    suicides += s.suicides;
    pickups += s.pickups;
    missed += s.missed;
    trapped += s.trapped;
    reversals += s.reversals;
    return *this;
  }
};
// All comparisons use equal-size evaluation batches. A faster loss earns nothing.
static bool stronger(const Score &a, const Score &b) {
  if (scoreFirst && a.reward != b.reward)
    return a.reward > b.reward;
  if (a.wins != b.wins)
    return a.wins > b.wins;
  if (a.reward != b.reward)
    return a.reward > b.reward;
  if (a.winningSecondsLeft != b.winningSecondsLeft)
    return a.winningSecondsLeft > b.winningSecondsLeft;
  return a.survival > b.survival;
}
// Promotion must demonstrate useful bombing without losing sampled safety.
// Compared batches have the same seeds, seat rotations and round counts.
static bool promotable(const Score &candidate, const Score &incumbent) {
  if (scoreFirst)
    return stronger(candidate, incumbent);
  return candidate.crates > 0 && candidate.crates >= incumbent.crates &&
         candidate.suicides <= incumbent.suicides && stronger(candidate, incumbent);
}
static void save(const fs::path &path, const BotPolicy &p) {
  auto temp = path;
  temp += ".tmp";
  std::ofstream o(temp);
  o << "BLASTIRMISH_POLICY " << BotPolicy::Version << ' ' << BotPolicy::Weights << '\n';
  o << std::setprecision(9);
  for (float w : p.weights)
    o << w << '\n';
  if (p.topology) {
    o << "TOPOLOGY_V2 " << p.topology->directControls << "\n";
    for (const auto &node : p.topology->nodes) {
      o << node.active << ' ' << node.bias << ' ' << node.count << '\n';
      for (int e = 0; e < node.count; ++e)
        o << node.edges[e].source << ' ' << node.edges[e].weight << '\n';
    }
  }
  o.close();
  if (!o)
    throw std::runtime_error("Cannot save policy");
  fs::rename(temp, path);
}
static BotPolicy load(const fs::path &path) {
  std::ifstream i(path);
  std::string magic;
  int version, count;
  if (!(i >> magic >> version >> count) || magic != "BLASTIRMISH_POLICY" ||
      version != BotPolicy::Version || count != BotPolicy::Weights)
    throw std::runtime_error("Incompatible policy: " + path.string());
  BotPolicy p;
  for (float &w : p.weights)
    if (!(i >> w))
      throw std::runtime_error("Truncated policy");
  std::string topologyTag;
  if (i >> topologyTag) {
    if (topologyTag != "TOPOLOGY_V1" && topologyTag != "TOPOLOGY_V2")
      throw std::runtime_error("Unknown topology format");
    p.topology = std::make_shared<BotTopology>();
    const bool legacy = topologyTag == "TOPOLOGY_V1";
    if (!legacy && !(i >> p.topology->directControls))
      throw std::runtime_error("Missing control mode");
    const int nodeCount = BotTopology::Hidden + (legacy ? 2 : BotTopology::Outputs);
    for (int n = 0; n < nodeCount; ++n) {
      auto &node = p.topology->nodes[n];
      if (!(i >> node.active >> node.bias >> node.count) || node.count < 0 ||
          node.count > BotTopology::MaxEdges)
        throw std::runtime_error("Invalid topology node");
      for (int e = 0; e < node.count; ++e) {
        if (!(i >> node.edges[e].source >> node.edges[e].weight))
          throw std::runtime_error("Truncated topology");
        if (legacy && node.edges[e].source >= BotTopology::LegacyInputs)
          node.edges[e].source += 32;
      }
    }
  }
  if (!p.valid())
    throw std::runtime_error("Invalid weights");
  return p;
}
static BotPolicy bootstrap(int level, std::mt19937 &rng) {
  BotPolicy p;
  std::normal_distribution<float> noise(0, .08f);
  for (int n = 0; n < BotPolicy::Hidden * (BotPolicy::Inputs + 1); ++n)
    p.weights[n] = noise(rng);
  const int output = BotPolicy::Hidden * (BotPolicy::Inputs + 1);
  const int stride = BotPolicy::Hidden + BotPolicy::Inputs + 1;
  const int direct = output + 1 + BotPolicy::Hidden;
  // Exact residual approximation of the rule-derived tactical score. Evolution
  // can alter both this starting point and the nonlinear hidden representation.
  p.weights[direct + 0] = -20.f * .8f / 12;
  p.weights[direct + 1] = -2.f / 12;
  p.weights[direct + 2] = (level == 0 ? 6.f : 10.f) / 12;
  p.weights[direct + 3] = 8.f / 12;
  p.weights[direct + 4] = (level == 0 ? 4.f : level == 1 ? 8.f : 12.f) * 3 / 12;
  p.weights[output + stride] = level == 0 ? -2.f : level == 1 ? -.95f : .2f;
  p.weights[output + stride + 1 + BotPolicy::Hidden + 4] = .4f;
  return p;
}
constexpr double SurvivalPointsPerSecond = .2;
constexpr double WinPoints = 100, FastWinPoints = 40;
constexpr double BombPoints = 1, CratePoints = 2, PowerUpPoints = 1, EliminationPoints = 20;
constexpr double SuicidePenalty = 100;
constexpr double NoBombPenalty = 20;
constexpr double EarlyDeathThreshold = 20, EarlyDeathPenalty = 20, DeathPenalty = 10;
constexpr double BombWarningPenalty = 2, BombUrgentPenalty = 12, BombExposureInterval = .5;
constexpr double BombInactivityGrace = 20, BombInactivityRate = 1;
struct ExposureTracker {
  std::array<double, 4> warning{}, urgent{}, idle{}, lastBombAt{};
  std::array<int, 4> placements{};
  void recordInactivity(const Player &p, double start, double end) {
    const int id = p.id;
    if (!p.alive && p.eliminatedAt <= start)
      return;
    if (p.bombsPlaced > placements[id]) {
      placements[id] = p.bombsPlaced;
      lastBombAt[id] = end;
      return;
    }
    const double aliveEnd = p.alive ? end : std::min(end, p.eliminatedAt);
    idle[id] += BombInactivityRate *
                std::max(0., aliveEnd - std::max(start, lastBombAt[id] + BombInactivityGrace));
  }
  void add(const ExposureTracker &other) {
    for (int id = 0; id < 4; ++id) {
      warning[id] += other.warning[id];
      urgent[id] += other.urgent[id];
    }
  }
  double operator[](int id) const {
    return BombWarningPenalty * std::floor((warning[id] + 1e-9) / BombExposureInterval) +
           BombUrgentPenalty * std::floor((urgent[id] + 1e-9) / BombExposureInterval) + idle[id];
  }
};
// Offline reward shaping only: game controls and simulation remain unchanged.
static ExposureTracker bombExposure(const Arena &a, double dt) {
  std::array<double, 4> earliest;
  earliest.fill(1e30);
  for (const auto &bomb : a.bombs) {
    const auto cells = a.blastCells(bomb);
    for (const auto &p : a.players)
      if (p.alive) {
        const int c = int(std::floor(p.y + .5)) * Width + int(std::floor(p.x + .5));
        if (std::find(cells.begin(), cells.end(), c) != cells.end())
          earliest[p.id] = std::min(earliest[p.id], bomb.at);
      }
  }
  ExposureTracker cost;
  const auto overlap = [&](double start, double end) {
    return std::max(0., std::min(a.time + dt, end) - std::max(a.time, start));
  };
  for (int id = 0; id < 4; ++id)
    if (earliest[id] < 1e29) {
      cost.warning[id] = overlap(earliest[id] - 2, earliest[id] - 1);
      cost.urgent[id] = overlap(earliest[id] - 1, earliest[id]);
    }
  return cost;
}
static void trainingTick(Arena &a, ExposureTracker &exposure) {
  const double dt = std::min(.05, RoundLimit - a.time);
  const auto cost = bombExposure(a, dt);
  exposure.add(cost);
  const double start = a.time;
  a.tick(dt, true);
  for (const auto &p : a.players)
    exposure.recordInactivity(p, start, a.time);
}
static Score learningScore(const Player &p, bool won, double duration, double exposure = 0) {
  Score s;
  s.games = 1;
  s.wins = won;
  s.deaths = !p.alive;
  s.kills = p.eliminations;
  s.pickups = p.upgradesCollected;
  s.placed = p.bombsPlaced;
  s.crates = p.cratesDestroyed;
  s.suicides = p.selfEliminated;
  s.simulatedSeconds = duration;
  s.survival = std::clamp(p.alive ? duration : p.eliminatedAt, 0.,
                          std::min(RoundLimit, std::max(0., duration)));
  if (won)
    s.winningSecondsLeft = std::max(0., RoundLimit - duration);
  s.reward =
      WinPoints * s.wins + FastWinPoints * s.winningSecondsLeft / RoundLimit +
      BombPoints * s.placed + CratePoints * s.crates + PowerUpPoints * s.pickups +
      EliminationPoints * s.kills - SuicidePenalty * s.suicides +
      (won ? 0 : SurvivalPointsPerSecond * s.survival) - (s.placed == 0 ? NoBombPenalty : 0) -
      (s.deaths ? (s.survival < EarlyDeathThreshold ? EarlyDeathPenalty : DeathPenalty) : 0) -
      exposure;
  return s;
}
// Reports describe the scoring constants above, so they cannot drift.
static std::string rewardWeightsJson() {
  std::ostringstream o;
  o << "{\"win\":" << WinPoints << ",\"fast_win_max\":" << FastWinPoints
    << ",\"bomb\":" << BombPoints << ",\"crate\":" << CratePoints
    << ",\"powerup\":" << PowerUpPoints << ",\"kill\":" << EliminationPoints
    << ",\"suicide\":" << -SuicidePenalty
    << ",\"survival_per_second_nonwinner\":" << SurvivalPointsPerSecond
    << ",\"no_bombs\":" << -NoBombPenalty
    << ",\"bomb_inactivity_grace_seconds\":" << BombInactivityGrace
    << ",\"bomb_inactivity_per_second\":" << -BombInactivityRate
    << ",\"early_death_before_seconds\":" << EarlyDeathThreshold
    << ",\"early_death\":" << -EarlyDeathPenalty << ",\"death\":" << -DeathPenalty
    << ",\"bomb_exposure_interval_seconds\":" << BombExposureInterval
    << ",\"bomb_warning_per_interval\":" << -BombWarningPenalty
    << ",\"bomb_urgent_per_interval\":" << -BombUrgentPenalty << '}';
  return o.str();
}
static Score play(const BotPolicy *candidate, unsigned seed, int layout, int seat,
                  const BotPolicy *archive, int difficulty = 2) {
  Arena a(seed, layout, difficulty);
  a.botControlled.fill(true);
  a.botPolicies.fill(nullptr);
  a.botPolicies[seat] = candidate;
  if (ordinaryStage) {
    a.botLevels.fill(1);
    a.botLevels[seat] = candidate ? difficulty : 1;
  }
  // Two rule opponents and one archived neural opponent; every seat rotates.
  if (archive && !ordinaryStage)
    a.botPolicies[(seat + 2) % 4] = archive;
  Score s;
  double diedAt = RoundLimit, nextAssessment = 0, idle = 0;
  double shaped = 0, travel = 0;
  int previousCell = -1, previousPrevious = -1;
  bool wasTrapped = false;
  std::map<int, double> opportunities;
  std::set<int> charged, collected;
  std::set<int> visited;
  auto reachable = [&](int limit) {
    std::array<int, Width * Height> distance;
    distance.fill(-1);
    std::array<int, Width * Height> queue{};
    const auto &p = a.players[seat];
    const int start = int(std::floor(p.y + .5)) * Width + int(std::floor(p.x + .5));
    int head = 0, tail = 1;
    queue[0] = start;
    distance[start] = 0;
    const int dx[] = {0, 1, 0, -1}, dy[] = {-1, 0, 1, 0};
    while (head < tail) {
      int c = queue[head++];
      if (distance[c] >= limit)
        continue;
      for (int d = 0; d < 4; d++) {
        int x = c % Width + dx[d], y = c / Width + dy[d];
        if (x < 0 || y < 0 || x >= Width || y >= Height || a.tile(x, y) != Floor)
          continue;
        int n = y * Width + x;
        if (distance[n] >= 0 || a.fire.count(n))
          continue;
        bool blocked = false;
        for (const auto &b : a.bombs)
          blocked |= b.x == x && b.y == y;
        const double threat = a.danger(x, y), arrival = (distance[c] + 1) / p.speed;
        if (blocked || (threat > 0 && 3 / threat <= arrival + .3))
          continue;
        distance[n] = distance[c] + 1;
        queue[tail++] = n;
      }
    }
    return distance;
  };
  int deadBefore = 0;
  bool recorded = false;
  ExposureTracker exposure;
  while (!a.ended && a.time < RoundLimit) {
    const auto before = a.players[seat];
    trainingTick(a, exposure);
    const auto &p = a.players[seat];
    if (before.alive)
      s.movement += std::hypot(p.x - before.x, p.y - before.y);
    if (before.alive && !winsOnly) {
      const double moved = std::hypot(p.x - before.x, p.y - before.y);
      travel += moved;
      idle = moved > .001 ? 0 : idle + .05;
      const int c = int(std::floor(p.y + .5)) * Width + int(std::floor(p.x + .5));
      visited.insert(c);
      if (c != previousCell) {
        if (c == previousPrevious &&
            a.danger(int(std::floor(p.x + .5)), int(std::floor(p.y + .5))) == 0) {
          ++s.reversals;
          shaped -= .15;
        }
        previousPrevious = previousCell;
        previousCell = c;
      }
      const int gained = (p.range - before.range) + (p.capacity - before.capacity) +
                         int(p.speed - before.speed + .01);
      if (p.range > before.range)
        collected.insert(c * 3 + int(Range));
      if (p.capacity > before.capacity)
        collected.insert(c * 3 + int(Capacity));
      if (p.speed > before.speed)
        collected.insert(c * 3 + int(Speed));
      s.pickups += gained;
      shaped += gained;
      if (idle > 5 && a.danger(int(std::floor(p.x + .5)), int(std::floor(p.y + .5))) == 0)
        shaped -= .005;
      if (p.alive && a.time >= nextAssessment) {
        nextAssessment = a.time + .5;
        const auto distance = reachable(Width + Height);
        bool refuge = false;
        for (int n = 0; n < Width * Height; ++n)
          if (distance[n] >= 0 && a.danger(n % Width, n / Width) == 0) {
            refuge = true;
            break;
          }
        const bool trapped =
            a.danger(int(std::floor(p.x + .5)), int(std::floor(p.y + .5))) > 0 && !refuge;
        if (trapped && !wasTrapped) {
          ++s.trapped;
          shaped -= 2;
        }
        wasTrapped = trapped;
        std::set<int> visible;
        for (const auto &pickup : a.pickups) {
          const int n = pickup.y * Width + pickup.x, key = n * 3 + int(pickup.kind);
          visible.insert(key);
          const bool useful = pickup.kind == Speed   ? p.speed < 10
                              : pickup.kind == Range ? p.range < 6
                                                     : p.capacity < 3;
          if (useful && distance[n] >= 0 && distance[n] <= 3 && a.danger(pickup.x, pickup.y) == 0) {
            opportunities[key] += .5;
            if (opportunities[key] >= 10 && !charged.count(key)) {
              ++s.missed;
              shaped -= .3;
              charged.insert(key);
            }
          }
        }
        for (auto it = opportunities.begin(); it != opportunities.end();) {
          if (!visible.count(it->first)) {
            if (it->second >= 2 && !collected.count(it->first) && !charged.count(it->first)) {
              ++s.missed;
              shaped -= .3;
            }
            charged.erase(it->first);
            collected.erase(it->first);
            it = opportunities.erase(it);
          } else
            ++it;
        }
      }
    }
    if (!a.players[seat].alive && !recorded) {
      diedAt = a.time;
      recorded = true;
      for (int i = 0; i < 4; ++i)
        deadBefore += i != seat && !a.players[i].alive;
    }
  }
  s.games = 1;
  s.simulatedSeconds = a.time;
  s.survival = std::min(diedAt, a.time);
  s.wins = a.result.winner == seat;
  if (s.wins)
    s.winningSecondsLeft = std::max(0., RoundLimit - a.time);
  s.draws = a.result.winner == -1 && !recorded;
  s.deaths = recorded;
  s.kills = a.players[seat].eliminations;
  if (winsOnly) {
    const auto learned = learningScore(a.players[seat], s.wins, a.time, exposure[seat]);
    s.survival = learned.survival;
    s.reward = learned.reward;
    s.pickups = learned.pickups;
    s.placed = learned.placed;
    s.crates = learned.crates;
    s.suicides = learned.suicides;
  } else if (ordinaryStage) {
    shaped += s.kills * 8;
    if (a.players[seat].eliminatedBy == seat)
      shaped -= 10;
    if (travel > 4 * std::max<std::size_t>(1, visited.size()))
      shaped -= 2;
    s.reward = 100 * s.wins - 20 * s.deaths + std::clamp(shaped, -15., 15.);
  } else {
    s.reward = s.wins + .15 * deadBefore / 3. + .02 * diedAt / RoundLimit + .1 * s.draws;
  }
  return s;
}
static Score evaluate(const BotPolicy *p, int games, unsigned seed, const BotPolicy *archive,
                      int level = 2) {
  Score result;
  for (int g = 0; g < games; ++g)
    result += play(p, seed + unsigned(g) * 104729u, g % 3, (g / 3) % 4, archive, level);
  return result;
}
static std::vector<Score> batch(const std::vector<BotPolicy> &population, int games, unsigned seed,
                                const BotPolicy *archive, int workers,
                                const std::vector<int> &levels = {}) {
  std::vector<Score> results(population.size());
  std::atomic<std::size_t> next{0};
  std::vector<std::thread> threads;
  for (int t = 0; t < workers; ++t)
    threads.emplace_back([&] {
      for (;;) {
        auto i = next.fetch_add(1);
        if (i >= population.size())
          break;
        results[i] = evaluate(&population[i], games, seed, archive, levels.empty() ? 2 : levels[i]);
      }
    });
  for (auto &t : threads)
    t.join();
  return results;
}
static void importTopology(BotPolicy &p) {
  if (p.topology)
    return;
  p.topology = std::make_shared<BotTopology>();
  for (int n = 0; n < 16; ++n) {
    auto &node = p.topology->nodes[n];
    node.active = true;
    node.bias = p.weights[n * 25];
    node.count = 24;
    for (int j = 0; j < 24; ++j)
      node.edges[j] = {j, p.weights[n * 25 + 1 + j]};
  }
  for (int output = 0; output < 2; ++output) {
    auto &node = p.topology->nodes[BotTopology::Hidden + output];
    node.active = true;
    int at = 400 + output * 41;
    node.bias = p.weights[at++];
    node.count = 40;
    for (int j = 0; j < 16; ++j)
      node.edges[j] = {BotTopology::Inputs + j, p.weights[at++]};
    for (int j = 0; j < 24; ++j)
      node.edges[16 + j] = {j, p.weights[at++]};
  }
}
static void importControls(BotPolicy &p) {
  importTopology(p);
  if (p.topology->directControls)
    return;
  p.topology = std::make_shared<BotTopology>(*p.topology);
  auto &net = *p.topology;
  const auto oldBomb = net.nodes[BotTopology::Hidden + 1];
  for (int d = 0; d < 4; ++d) {
    auto &node = net.nodes[BotTopology::Hidden + d];
    node = {};
    node.active = true;
    // Conservative initial logits: mutations may change every preference.
    node.bias = -.9f;
    node.count = 8;
    const float w[8] = {1.15f, -4.f, -3.f, -2.f, .1f, .1f, .2f, -.1f};
    for (int j = 0; j < 8; ++j)
      node.edges[j] = {BotTopology::LegacyInputs + d * 8 + j, w[j]};
  }
  auto &bomb = net.nodes[BotTopology::Hidden + 4];
  bomb = oldBomb;
  bomb.active = true;
  // Preserve learned bomb features while encouraging initial crate breaking.
  bomb.bias = std::max(bomb.bias, -.5f);
  if (bomb.count + 2 <= BotTopology::MaxEdges) {
    bomb.edges[bomb.count++] = {3, 2.f};
    bomb.edges[bomb.count++] = {23, -4.f};
  }
  net.directControls = true;
}
static void warmStartButtons(BotPolicy &student, const BotPolicy &teacher) {
  struct Example {
    std::array<float, 56> x;
    std::array<float, 5> y;
  };
  std::vector<Example> examples;
  for (int game = 0; game < 36; ++game) {
    Arena a(0xe4110000u + unsigned(game) * 104729u, game % 3, 2);
    a.botControlled.fill(true);
    a.botPolicies.fill(nullptr);
    a.botPolicies[0] = &teacher;
    while (!a.ended && a.time < RoundLimit && a.players[0].alive) {
      const auto &p = a.players[0];
      const auto base =
          a.botObservation(0, int(std::floor(p.x + .5)), int(std::floor(p.y + .5)), 0);
      const auto context = a.botContext(0);
      Example sample{};
      for (int i = 0; i < 24; ++i)
        sample.x[i] = base[i];
      for (int i = 0; i < 32; ++i)
        sample.x[24 + i] = context[BotTopology::LegacyInputs + i];
      const int nextId = a.nextId;
      a.tick(.08, true);
      sample.y = {float(a.players[0].inputY < 0), float(a.players[0].inputY > 0),
                  float(a.players[0].inputX < 0), float(a.players[0].inputX > 0), 0};
      for (const auto &bomb : a.bombs)
        if (bomb.owner == 0 && bomb.id >= nextId)
          sample.y[4] = 1;
      examples.push_back(sample);
    }
  }
  auto &net = *student.topology;
  for (int o = 0; o < 5; ++o) {
    auto &node = net.nodes[BotTopology::Hidden + o];
    node = {};
    node.active = true;
    node.count = 56;
    node.bias = o == 4 ? -4.f : -1.5f;
    for (int i = 0; i < 56; ++i)
      node.edges[i] = {i < 24 ? i : BotTopology::LegacyInputs + i - 24, 0};
  }
  if (examples.empty())
    throw std::runtime_error("Teacher produced no examples");
  const auto positive =
      std::count_if(examples.begin(), examples.end(), [](const Example &e) { return e.y[4] > 0; });
  if (!positive)
    throw std::runtime_error("Teacher never placed a bomb");
  // Successful placements are rare because capacity/fuse enforce long waits.
  // Give positives more weight instead of learning an almost-always-off button.
  const float bombWeight = std::clamp(float(examples.size() - positive) / positive, 1.f, 30.f);
  std::mt19937 rng(20261128);
  auto trainStage = [&](int first, int last) {
    for (int epoch = 0; epoch < 6; ++epoch) {
      std::shuffle(examples.begin(), examples.end(), rng);
      for (const auto &sample : examples)
        for (int o = first; o < last; ++o) {
          auto &node = net.nodes[BotTopology::Hidden + o];
          float sum = node.bias;
          for (int i = 0; i < 56; ++i)
            sum += node.edges[i].weight * sample.x[i];
          const float predicted = 1 / (1 + std::exp(-std::clamp(sum, -20.f, 20.f)));
          const float weight = o == 4 && sample.y[o] > 0 ? bombWeight : 1.f;
          const float gradient = .005f * weight * (sample.y[o] - predicted);
          node.bias = std::clamp(node.bias + gradient, -20.f, 20.f);
          for (int i = 0; i < 56; ++i)
            node.edges[i].weight =
                std::clamp(node.edges[i].weight + gradient * sample.x[i], -20.f, 20.f);
        }
    }
  };
  trainStage(0, 4); // Establish directional controls before learning attacks.
  trainStage(4, 5); // Freeze movement while fitting the bomb output.
  std::cout << "WARM_START teacher_action_examples=" << examples.size()
            << " movement_epochs=6 bomb_epochs=6 bomb_positive_examples=" << positive
            << " bomb_positive_weight=" << bombWeight << '\n'
            << std::flush;
}
static void mutateTopology(BotPolicy &p, std::mt19937 &rng, float sigma) {
  p.topology = std::make_shared<BotTopology>(*p.topology);
  auto &net = *p.topology;
  std::normal_distribution<float> noise(0, 1);
  auto adjust = [&](float &w) { w = std::clamp(w + sigma * noise(rng), -20.f, 20.f); };
  for (auto &node : net.nodes)
    if (node.active) {
      if (rng() % 4 == 0)
        adjust(node.bias);
      for (int e = 0; e < node.count; ++e)
        if (rng() % 4 == 0)
          adjust(node.edges[e].weight);
    }
  if (rng() % 5 == 0) { // Add/remove a feed-forward connection.
    int n = rng() % (BotTopology::Hidden + (net.directControls ? 5 : 2));
    auto &node = net.nodes[n];
    if (node.active) {
      if (node.count && rng() % 2) {
        int e = rng() % node.count;
        node.edges[e] = node.edges[--node.count];
      } else if (node.count < BotTopology::MaxEdges) {
        int source =
            rng() % (BotTopology::Inputs + (n < BotTopology::Hidden ? n : BotTopology::Hidden));
        bool duplicate = false;
        for (int e = 0; e < node.count; ++e)
          duplicate |= node.edges[e].source == source;
        if (!duplicate)
          node.edges[node.count++] = {source, sigma * noise(rng)};
      }
    }
  }
  if (rng() % 20 == 0) { // Add/remove a hidden neuron, never altering I/O dimensions.
    int n = rng() % BotTopology::Hidden;
    auto &node = net.nodes[n];
    if (node.active) {
      node = {};
      for (auto &target : net.nodes)
        for (int e = 0; e < target.count;) {
          if (target.edges[e].source == BotTopology::Inputs + n)
            target.edges[e] = target.edges[--target.count];
          else
            ++e;
        }
    } else {
      node.active = true;
      node.count = 4;
      for (int e = 0; e < 4; ++e)
        node.edges[e] = {int(rng() % BotTopology::Inputs), sigma * noise(rng)};
      for (int o = 0; o < (net.directControls ? 5 : 2); ++o) {
        auto &target = net.nodes[BotTopology::Hidden + o];
        if (target.count < BotTopology::MaxEdges)
          target.edges[target.count++] = {BotTopology::Inputs + n, sigma * noise(rng)};
      }
    }
  }
}
struct MutationSchedule {
  float sigma = .6f;
  int reheats = 0;
  double lastImprovement = 0;
  void promoted() { sigma = std::max(.04f, sigma * .99f); }
  void probe(bool improved, double elapsed) {
    if (improved) {
      lastImprovement = elapsed;
      sigma = std::max(.04f, sigma * .9f);
    } else if (elapsed - lastImprovement >= 120) {
      sigma = std::min(1.2f, std::max(.6f, sigma * 2));
      lastImprovement = elapsed;
      ++reheats;
    }
  }
};
struct DuelResult {
  std::array<Score, 4> scores{};
  int draws = 0;
};
static int selfPlay(const BotPolicy &initial, const fs::path &output, int workers, double seconds,
                    unsigned seed) {
  winsOnly = true;
  scoreFirst = true;
  ordinaryStage = true; // External measurement only; never used for selection.
  BotPolicy baseline = initial;
  const bool needsWarmStart = !initial.topology || !initial.topology->directControls;
  importControls(baseline);
  if (needsWarmStart)
    throw std::runtime_error(
        "Self-play requires a prepared five-button policy; no ordinary-bot warm-start is run");
  std::mt19937 rng(seed);
  std::normal_distribution<float> noise(0, 1);
  const auto begin = Clock::now();
  int generation = 0, rounds = 0, draws = 0, promotions = 0, rejected = 0;
  constexpr double benchmarkInterval = 1800;
  constexpr int repetitions = 4;
  double nextReport = benchmarkInterval, nextHeartbeat = 0;
  std::ofstream log(output / "progress.csv");
  log << "elapsed_seconds,generation,selfplay_rounds,draws,ordinary_wins,ordinary_games,mean_"
         "victory_seconds,hidden_neurons,connections,bombs,crates,powerups,kills,suicides,mean_"
         "reward,mean_alive_seconds\n";
  auto report = [&](bool final) {
    const double elapsed = std::chrono::duration<double>(Clock::now() - begin).count();
    const int count = 384;
    const unsigned testSeed =
        final ? 0xdf110000u : 0xb5110000u + unsigned(elapsed / benchmarkInterval) * 104729u;
    // Rotating external scenarios are diagnostics, not fitness or winner selection.
    // Assign complete 12-round diagnostic blocks so any worker count keeps
    // equal coverage of layouts and seats, including 12-core machines.
    const int checkWorkers = std::min(workers, count / 12);
    std::vector<Score> scores(checkWorkers);
    std::vector<std::thread> checks;
    for (int i = 0; i < checkWorkers; ++i)
      checks.emplace_back([&, i] {
        const int games = 12 * (count / 12 / checkWorkers + (i < count / 12 % checkWorkers));
        scores[i] = evaluate(&baseline, games, testSeed + unsigned(i) * 10000019u, nullptr);
      });
    for (auto &t : checks)
      t.join();
    Score total;
    for (const auto &score : scores)
      total += score;
    double winTime = total.wins ? RoundLimit - total.winningSecondsLeft / total.wins : 0;
    log << elapsed << ',' << generation << ',' << rounds << ',' << draws << ',' << total.wins << ','
        << total.games << ',' << winTime << ',' << baseline.topology->neurons() << ','
        << baseline.topology->connections() << ',' << total.placed << ',' << total.crates << ','
        << total.pickups << ',' << total.kills << ',' << total.suicides << ','
        << total.reward / total.games << ',' << total.survival / total.games << '\n';
    log.flush();
    save(output / "champion.policy", baseline);
    save(output / ("benchmark-" + std::to_string(int(elapsed)) + ".policy"), baseline);
    std::cout << (final ? "FINAL" : "PROGRESS") << " elapsed=" << elapsed
              << " generations=" << generation << " rounds=" << rounds << " draws=" << draws
              << " ordinary_wins=" << total.wins << '/' << total.games
              << " neurons=" << baseline.topology->neurons()
              << " connections=" << baseline.topology->connections()
              << " mean_win_seconds=" << winTime
              << " mean_alive_seconds=" << total.survival / total.games
              << " mean_reward=" << total.reward / total.games << " kills=" << total.kills
              << " crates=" << total.crates << " suicides=" << total.suicides << '\n'
              << std::flush;
    if (final) {
      std::ofstream o(output / "report.json");
      o << "{\"self_play\":true,\"topology_evolution\":true,\"workers\":" << workers
        << ",\"outputs\":5,\"direct_controls\":true,\"elapsed_seconds\":" << elapsed
        << ",\"generations\":" << generation << ",\"rounds\":" << rounds << ",\"draws\":" << draws
        << ",\"ordinary_wins\":" << total.wins << ",\"ordinary_games\":" << total.games
        << ",\"reward_weights\":" << rewardWeightsJson() << ",\"mean_reward\":"
        << total.reward / total.games << ",\"kills\":" << total.kills
        << ",\"crates\":" << total.crates << ",\"suicides\":" << total.suicides
        << ",\"mean_alive_seconds\":" << total.survival / total.games
        << ",\"mean_victory_seconds\":" << winTime << ",\"installed\":false}\n";
    }
  };
  MutationSchedule schedule;
  const BotPolicy reference = baseline;
  auto probe = [&](const BotPolicy &policy) {
    std::vector<Score> scores(48);
    std::vector<std::thread> threads;
    for (int worker = 0; worker < workers; ++worker)
      threads.emplace_back([&, worker] {
        for (int game = worker; game < 48; game += workers) {
          Arena a(0x58120000u + unsigned(game) * 104729u, game % 3, 2);
          a.botControlled.fill(true);
          a.botPolicies.fill(&reference);
          const int seat = (game / 3) % 4;
          a.botPolicies[seat] = &policy;
          ExposureTracker exposure;
          while (!a.ended && a.time < RoundLimit)
            trainingTick(a, exposure);
          scores[game] =
              learningScore(a.players[seat], a.result.winner == seat, a.time, exposure[seat]);
        }
      });
    for (auto &thread : threads)
      thread.join();
    Score total;
    for (const auto &score : scores)
      total += score;
    return total;
  };
  Score bestProbe = probe(reference);
  double nextProbe = 60;
  std::ofstream adaptive(output / "adaptive.csv");
  adaptive
      << "elapsed_seconds,mutation_sigma,reheats,reference_wins,reference_games,reward,suicides\n";
  save(output / "starting.policy", baseline);
  save(output / "champion.policy", baseline);
  while (std::chrono::duration<double>(Clock::now() - begin).count() < seconds) {
    std::vector<std::array<BotPolicy, 4>> groups(workers);
    const float sigma = schedule.sigma;
    for (auto &group : groups)
      for (int i = 0; i < 4; ++i) {
        group[i] = baseline;
        if (i != 0) {
          // Keep one conservative child and explore wider changes in the others.
          mutateTopology(group[i], rng, sigma * (i == 1 ? .5f : i == 2 ? 1.f : 1.5f));
          if (i == 3) {
            auto &bomb = group[i].topology->nodes[BotTopology::Hidden + 4];
            bomb.bias = std::clamp(bomb.bias + noise(rng) * .8f, -20.f, 20.f);
          }
        }
      }
    std::vector<DuelResult> results(workers);
    std::vector<std::thread> threads;
    for (int worker = 0; worker < workers; ++worker)
      threads.emplace_back([&, worker] {
        // Four independent FFA rounds rotate all candidate seats.
        // All opponents are the incumbent or its mutations, never ordinary bots.
        for (int repeat = 0; repeat < repetitions; ++repeat) {
          Arena a(seed + unsigned(generation) * 104729u + unsigned(worker) * 10000019u +
                      unsigned(repeat) * 15485863u,
                  (generation + worker + repeat) % 3, 2);
          a.botControlled.fill(true);
          for (int seat = 0; seat < 4; ++seat)
            a.botPolicies[seat] = &groups[worker][(seat + repeat) % 4];
          ExposureTracker exposure;
          while (!a.ended && a.time < RoundLimit)
            trainingTick(a, exposure);
          results[worker].draws += a.result.winner < 0;
          for (int seat = 0; seat < 4; ++seat)
            results[worker].scores[(seat + repeat) % 4] +=
                learningScore(a.players[seat], a.result.winner == seat, a.time, exposure[seat]);
        }
      });
    for (auto &t : threads)
      t.join();
    rounds += workers * repetitions;
    int bestWorker = -1, bestPlayer = -1;
    for (int worker = 0; worker < workers; ++worker) {
      draws += results[worker].draws;
      // A mutation must first beat the unchanged incumbent in its own group.
      for (int player = 1; player < 4; ++player)
        if (promotable(results[worker].scores[player], results[worker].scores[0]) &&
            (bestWorker < 0 ||
             stronger(results[worker].scores[player], results[bestWorker].scores[bestPlayer]))) {
          bestWorker = worker;
          bestPlayer = player;
        }
    }
    if (bestWorker >= 0) {
      const auto &challengers = groups[bestWorker];
      // Fresh seeds, three layouts and all seats confirm the proposed replacement.
      std::array<DuelResult, 12> confirmation{};
      std::vector<std::thread> checks;
      const int checkWorkers = std::min(workers, 12);
      for (int worker = 0; worker < checkWorkers; ++worker)
        checks.emplace_back([&, worker] {
          for (int repeat = worker; repeat < 12; repeat += checkWorkers) {
            Arena a(0x79110000u + seed + unsigned(generation) * 104729u +
                        unsigned(repeat) * 15485863u,
                    repeat / 4, 2);
            a.botControlled.fill(true);
            for (int seat = 0; seat < 4; ++seat)
              a.botPolicies[seat] = &challengers[(seat + repeat) % 4];
            ExposureTracker exposure;
            while (!a.ended && a.time < RoundLimit)
              trainingTick(a, exposure);
            confirmation[repeat].draws = a.result.winner < 0;
            for (int seat = 0; seat < 4; ++seat)
              confirmation[repeat].scores[(seat + repeat) % 4] =
                  learningScore(a.players[seat], a.result.winner == seat, a.time, exposure[seat]);
          }
        });
      for (auto &thread : checks)
        thread.join();
      Score incumbent, candidate;
      for (const auto &result : confirmation) {
        incumbent += result.scores[0];
        candidate += result.scores[bestPlayer];
        draws += result.draws;
      }
      rounds += 12;
      if (promotable(candidate, incumbent)) {
        baseline = challengers[bestPlayer];
        ++promotions;
        schedule.promoted();
      } else
        ++rejected;
    }
    ++generation;
    if (generation % 50 == 0)
      save(output / "champion.policy", baseline);
    const double elapsed = std::chrono::duration<double>(Clock::now() - begin).count();
    if (elapsed >= nextProbe) {
      const Score measured = probe(baseline);
      const bool improved = stronger(measured, bestProbe);
      if (improved)
        bestProbe = measured;
      schedule.probe(improved, elapsed);
      adaptive << elapsed << ',' << schedule.sigma << ',' << schedule.reheats << ','
               << measured.wins << ',' << measured.games << ',' << measured.reward / measured.games
               << ',' << measured.suicides << '\n';
      adaptive.flush();
      nextProbe = elapsed + 60;
    }
    if (elapsed >= nextHeartbeat) {
      std::ofstream heartbeat(output / "status.json");
      heartbeat << "{\"elapsed_seconds\":" << elapsed << ",\"generations\":" << generation
                << ",\"promotions\":" << promotions << ",\"rejected_promotions\":" << rejected
                << ",\"rounds\":" << rounds << ",\"workers\":" << workers
                << ",\"mutation_sigma\":" << schedule.sigma
                << ",\"mutation_reheats\":" << schedule.reheats
                << ",\"fixed_reference_best_wins\":" << bestProbe.wins
                << ",\"fixed_reference_games\":" << bestProbe.games
                << ",\"benchmark_interval_seconds\":1800,\"training_opponents\":\"self-play "
                   "only\",\"hidden_neurons\":"
                << baseline.topology->neurons()
                << ",\"connections\":" << baseline.topology->connections() << "}\n";
      heartbeat.flush();
      nextHeartbeat = elapsed + 60;
    }
    if (elapsed >= nextReport) {
      report(false);
      nextReport += benchmarkInterval;
    }
  }
  report(true);
  return 0;
}
static void header(const fs::path &path, const std::array<BotPolicy, 3> &policies, bool accepted) {
  std::ofstream o(path);
  o << "// Generated offline by tools/bot-training; inference weights "
       "only.\n#pragma once\n#include \"policy.hpp\"\nnamespace skirmish "
       "{\ninline constexpr bool TrainedBotsAccepted = "
    << (accepted ? "true" : "false")
    << ";\ninline const std::array<BotPolicy,3> TrainedBotPolicies{{\n";
  o << std::setprecision(9) << std::showpoint;
  for (const auto &p : policies) {
    o << "BotPolicy{{";
    for (float w : p.weights)
      o << w << "f,";
    o << "}},\n";
  }
  o << "}};\n}\n";
}
static void checkSelection() {
  std::mt19937 rng(42);
  BotPolicy original = bootstrap(2, rng), imported = original;
  importTopology(imported);
  BotPolicy::Observation observation{};
  for (int i = 0; i < 24; ++i)
    observation[i] = float(i) / 24;
  const auto a = original.evaluate(observation), b = imported.evaluate(observation);
  if (std::abs(a[0] - b[0]) > 1e-5 || std::abs(a[1] - b[1]) > 1e-5)
    throw std::runtime_error("Topology import changed the learned policy");
  for (int i = 0; i < 2000; ++i) {
    mutateTopology(imported, rng, .04f);
    if (!imported.valid())
      throw std::runtime_error("Invalid topology mutation");
  }

  MutationSchedule schedule;
  for (int i = 0; i < 10000; ++i)
    schedule.promoted();
  if (schedule.sigma < .04f || schedule.sigma > .041f)
    throw std::runtime_error("Mutation cooling bounds failed");
  schedule.probe(false, 119);
  if (schedule.reheats)
    throw std::runtime_error("Premature mutation reheat");
  schedule.probe(false, 120);
  if (schedule.sigma < .6f || schedule.reheats != 1)
    throw std::runtime_error("Stagnation must restore large mutations");
  schedule.probe(true, 180);
  schedule.probe(false, 240);
  if (schedule.reheats != 1)
    throw std::runtime_error("Reference improvement must reset stagnation timer");
  for (int t = 360; t < 10000; t += 120)
    schedule.probe(false, t);
  if (schedule.sigma > 1.2f)
    throw std::runtime_error("Mutation reheat upper bound failed");
  Arena exposureArena(71, 0);
  exposureArena.botControlled.fill(false);
  for (auto &row : exposureArena.grid)
    row.fill(Floor);
  exposureArena.players[0].x = 1;
  exposureArena.players[0].y = 1;
  exposureArena.bombs = {{2000, 1, 3, 1, 3, 1.5}};
  const double integrated = bombExposure(exposureArena, .75)[0];
  if (std::abs(integrated - 2) > 1e-9)
    throw std::runtime_error("Bomb exposure threshold integration failed");
  ExposureTracker sliced;
  for (int i = 0; i < 15; ++i) {
    exposureArena.time = i * .05;
    sliced.add(bombExposure(exposureArena, .05));
  }
  if (std::abs(sliced[0] - integrated) > 1e-9)
    throw std::runtime_error("Bomb exposure must scale with simulation time");
  exposureArena.time = 0;
  exposureArena.grid[1][2] = Solid;
  if (bombExposure(exposureArena, .75)[0] != 0)
    throw std::runtime_error("Walls must shield bomb exposure");
  exposureArena.grid[1][2] = Fragile;
  if (bombExposure(exposureArena, .75)[0] != 0)
    throw std::runtime_error("Crates must stop bomb exposure beyond them");
  exposureArena.grid[1][2] = Floor;
  exposureArena.bombs[0].range = 1;
  if (bombExposure(exposureArena, .75)[0] != 0)
    throw std::runtime_error("Bomb exposure must respect range");
  exposureArena.bombs[0].range = 3;
  exposureArena.bombs.push_back({2001, 1, 3, 1, 3, 1.5});
  if (std::abs(bombExposure(exposureArena, .75)[0] - integrated) > 1e-9)
    throw std::runtime_error("Overlapping threats must not duplicate exposure penalty");
  ExposureTracker counter;
  counter.warning[0] = .49;
  if (counter[0] != 0)
    throw std::runtime_error("Exposure penalty must wait for a half-second");
  counter.warning[0] += .01;
  if (counter[0] != 2)
    throw std::runtime_error("Warning half-second must cost two points");
  counter.urgent[0] = .5;
  if (counter[0] != 14)
    throw std::runtime_error("Urgent half-second must cost twelve points");
  counter.warning[0] = 1;
  counter.urgent[0] = 1;
  if (counter[0] != 28)
    throw std::runtime_error("Full danger window must cost 28 points");
  Player quietPlayer;
  quietPlayer.id = 0;
  quietPlayer.alive = true;
  ExposureTracker quiet;
  quiet.recordInactivity(quietPlayer, 19.9, 20.1);
  if (std::abs(quiet[0] - .1) > 1e-9)
    throw std::runtime_error("Inactivity grace boundary failed");
  quietPlayer.bombsPlaced = 1;
  quiet.recordInactivity(quietPlayer, 20.1, 20.2);
  quiet.recordInactivity(quietPlayer, 20.2, 40.2);
  if (std::abs(quiet[0] - .1) > 1e-9)
    throw std::runtime_error("Successful bomb must restart inactivity grace");
  quiet.recordInactivity(quietPlayer, 40.2, 41.2);
  if (std::abs(quiet[0] - 1.1) > 1e-9)
    throw std::runtime_error("One early bomb must not exempt later inactivity");
  quietPlayer.alive = false;
  quietPlayer.eliminatedAt = 42;
  quiet.recordInactivity(quietPlayer, 41.2, 43);
  quiet.recordInactivity(quietPlayer, 43, 50);
  if (std::abs(quiet[0] - 1.9) > 1e-9)
    throw std::runtime_error("Inactivity penalty must stop at death");
  Player sample;
  sample.alive = true;
  auto rewardFor = [&] { return learningScore(sample, false, 0).reward; };
  if (learningScore(sample, false, 0, 4).reward != learningScore(sample, false, 0).reward - 4)
    throw std::runtime_error("Bomb exposure must contribute to reward");
  const double idle = rewardFor();
  if (idle != -NoBombPenalty)
    throw std::runtime_error("No-bomb penalty failed");
  sample.bombsPlaced = 1;
  const double placed = rewardFor();
  if (placed != 1)
    throw std::runtime_error("Successful placement must remove no-bomb penalty");
  sample.bombsPlaced = 2;
  if (rewardFor() - placed != 1)
    throw std::runtime_error("Bomb reward failed");
  sample.bombsPlaced = 1;
  sample.cratesDestroyed = 1;
  if (rewardFor() - placed != 2)
    throw std::runtime_error("Crate reward ratio failed");
  sample.cratesDestroyed = 0;
  sample.eliminations = 1;
  if (rewardFor() - placed != 20)
    throw std::runtime_error("Kill reward ratio failed");
  sample.eliminations = 0;
  sample.selfEliminated = true;
  if (rewardFor() - placed != -100)
    throw std::runtime_error("Suicide penalty failed");
  sample.selfEliminated = false;
  const auto early = learningScore(sample, false, 10), late = learningScore(sample, false, 20);
  if (std::abs(late.reward - early.reward - 2) > 1e-9)
    throw std::runtime_error("Survival reward failed");
  sample.alive = false;
  sample.eliminatedAt = 5;
  if (learningScore(sample, false, 20).survival != 5)
    throw std::runtime_error("Post-death survival credit failed");
  // Compare death versus survival at the same game time to isolate penalties.
  for (const double at : {19.999, 20., 20.001}) {
    sample.alive = true;
    const auto alive = learningScore(sample, false, at);
    sample.alive = false;
    sample.eliminatedAt = at;
    const auto dead = learningScore(sample, false, at);
    const double penalty = at < 20 ? 20 : 10;
    if (std::abs(alive.reward - dead.reward - penalty) > 1e-9)
      throw std::runtime_error("General death penalty boundary failed");
    sample.selfEliminated = true;
    if (std::abs(dead.reward - learningScore(sample, false, at).reward - 100) > 1e-9)
      throw std::runtime_error("Death and suicide penalties must accumulate");
    sample.selfEliminated = false;
  }
  sample.alive = true;
  if (FastWinPoints <= SurvivalPointsPerSecond * RoundLimit)
    throw std::runtime_error("Fast-win bonus must outweigh full-round survival credit");
  if (learningScore(sample, true, 20).reward <= learningScore(sample, false, RoundLimit).reward)
    throw std::runtime_error("Fast victory must outweigh full-round survival");
  if (learningScore(sample, true, 10).reward !=
      1 + WinPoints + FastWinPoints * (RoundLimit - 10) / RoundLimit)
    throw std::runtime_error("Living winner must not receive a death penalty");
  if (!stronger(learningScore(sample, true, 10), learningScore(sample, true, 20)))
    throw std::runtime_error("Survival must not favor slower victories");
  Score shortLife, longLife;
  shortLife.survival = 1;
  longLife.survival = 2;
  if (!stronger(longLife, shortLife))
    throw std::runtime_error("Draw survival tie failed");
  shortLife.reward = 1;
  if (!stronger(shortLife, longLife))
    throw std::runtime_error("Zero-win score fallback failed");

  Score passive, productive;
  productive.wins = 1;
  if (promotable(productive, passive))
    throw std::runtime_error("Passive winner must not pass activity gate");
  productive.crates = 1;
  if (!promotable(productive, passive))
    throw std::runtime_error("Safe productive winner must pass promotion");
  productive.suicides = 1;
  if (promotable(productive, passive))
    throw std::runtime_error("Promotion must preserve sampled suicide safety");
  productive.suicides = 0;
  passive.crates = 2;
  if (promotable(productive, passive))
    throw std::runtime_error("Promotion must retain crate breaking ability");
  scoreFirst = true;
  Score scoredWinner, scoredLoser;
  scoredWinner.wins = 1;
  scoredWinner.reward = 1;
  scoredLoser.reward = 2;
  if (!stronger(scoredLoser, scoredWinner) || !promotable(scoredLoser, scoredWinner))
    throw std::runtime_error(
        "Self-play must select highest score regardless of wins or activity gates");
  if (stronger(scoredWinner, scoredLoser) || stronger(scoredLoser, scoredLoser))
    throw std::runtime_error("Score selection ordering failed");
  scoreFirst = false;
  Score win, loss;
  win.wins = 1;
  loss.reward = 100000;
  loss.winningSecondsLeft = 100000;
  if (!stronger(win, loss))
    throw std::runtime_error("Win priority failed");
  loss = win;
  win.reward = 1;
  loss.winningSecondsLeft = 100000;
  if (!stronger(win, loss))
    throw std::runtime_error("Reward priority failed");
  loss = win;
  win.winningSecondsLeft = 10;
  if (!stronger(win, loss))
    throw std::runtime_error("Victory speed tie failed");
  loss = win;
  win.reward = 2;
  if (!stronger(win, loss) || stronger(win, win))
    throw std::runtime_error("Selection tie handling failed");
}
int main(int argc, char **argv) try {
  checkSelection();
  int workers = 8, populationSize = 48, games = 12, validationGames = 384;
  double seconds = 35000;
  unsigned seed = 20261124;
  fs::path output = "build-training/run";
  bool benchmark = false, evaluateOnly = false, selfPlayMode = false, prepareControls = false;
  fs::path resume;
  for (int i = 1; i < argc; ++i) {
    std::string arg = argv[i];
    auto value = [&]() -> std::string {
      if (++i >= argc)
        throw std::runtime_error("Missing argument");
      return argv[i];
    };
    if (arg == "--prepare-controls")
      prepareControls = true;
    else if (arg == "--self-play")
      selfPlayMode = true;
    else if (arg == "--seconds")
      seconds = std::stod(value());
    else if (arg == "--workers")
      workers = std::stoi(value());
    else if (arg == "--population")
      populationSize = std::stoi(value());
    else if (arg == "--games")
      games = std::stoi(value());
    else if (arg == "--validation-games")
      validationGames = std::stoi(value());
    else if (arg == "--seed")
      seed = std::stoul(value());
    else if (arg == "--output")
      output = value();
    else if (arg == "--ordinary-only")
      ordinaryStage = true;
    else if (arg == "--evaluate-only")
      evaluateOnly = true;
    else if (arg == "--resume")
      resume = value();
    else if (arg == "--benchmark")
      benchmark = true;
    else
      throw std::runtime_error("Unknown argument: " + arg);
  }
  if (workers < 1 || populationSize < 8 || games < 12 || games % 12 || seconds < 0 ||
      validationGames < 12 || validationGames % 12)
    throw std::runtime_error("Invalid settings; games must balance three layouts and four seats");
  fs::create_directories(output);
  std::mt19937 rng(seed);
  auto easy = bootstrap(0, rng), normal = bootstrap(1, rng), hard = bootstrap(2, rng);
  const auto begin = Clock::now();
  if (!resume.empty())
    normal = load(resume);
  if (prepareControls) {
    if (selfPlayMode)
      throw std::runtime_error("Prepare controls separately before self-play");
    const BotPolicy teacher = load("models/volcano-v1/hard.policy");
    BotPolicy prepared = resume.empty() ? teacher : normal;
    if (prepared.topology)
      prepared.topology = std::make_shared<BotTopology>(*prepared.topology);
    importControls(prepared);
    warmStartButtons(prepared, teacher);
    save(output / "champion.policy", prepared);
    winsOnly = true;
    ordinaryStage = true;
    const auto before = evaluate(&normal, 96, 0xc7110000u, nullptr);
    const auto score = evaluate(&prepared, 96, 0xc7110000u, nullptr);
    std::cout << "PREPARED wins=" << score.wins << "/" << score.games << " bombs=" << score.placed
              << " crates=" << score.crates << " suicides=" << score.suicides
              << " mean_tiles_travelled=" << score.movement / score.games << '\n';
    std::ofstream report(output / "preparation-report.json");
    report << "{\"games_per_model\":96,\"installed\":false,\"before\":{\"wins\":" << before.wins
           << ",\"bombs\":" << before.placed << ",\"crates\":" << before.crates
           << ",\"mean_tiles_travelled\":" << before.movement / 96
           << "},\"prepared\":{\"wins\":" << score.wins << ",\"bombs\":" << score.placed
           << ",\"crates\":" << score.crates << ",\"suicides\":" << score.suicides
           << ",\"mean_tiles_travelled\":" << score.movement / 96 << "}}\n";
    return 0;
  }
  if (selfPlayMode) {
    return selfPlay(normal, output, workers, seconds, seed);
  }
  if (evaluateOnly) {
    std::ofstream report(output / "ordinary-evaluation.json");
    report << "{\"opponents\":\"three ordinary rule bots\",\"rounds_per_model\":" << validationGames
           << ",\"results\":[";
    for (int level = 0; level < 3; ++level) {
      const auto p = load(fs::path("models/volcano-v1") / (level == 0   ? "easy.policy"
                                                           : level == 1 ? "normal.policy"
                                                                        : "hard.policy"));
      const auto result = evaluate(&p, validationGames, 0xc5110000u, nullptr, level);
      if (level)
        report << ',';
      report << "{\"level\":" << level << ",\"wins\":" << result.wins
             << ",\"deaths\":" << result.deaths << ",\"kills\":" << result.kills
             << ",\"pickups\":" << result.pickups << ",\"missed_opportunities\":" << result.missed
             << ",\"trapped_events\":" << result.trapped << ",\"reversals\":" << result.reversals
             << '}';
      std::cout << "level=" << level << " wins=" << result.wins << '/' << validationGames
                << " reversals=" << result.reversals << " trapped=" << result.trapped << '\n'
                << std::flush;
    }
    report << "]}\n";
    return 0;
  }

  if (benchmark) {
    std::vector<BotPolicy> group(workers, normal);
    auto scores = batch(group, games, seed, &hard, workers);
    double duration = std::chrono::duration<double>(Clock::now() - begin).count(), simulated = 0;
    for (const auto &s : scores)
      simulated += s.simulatedSeconds;
    std::cout << "{\"games\":" << workers * games << ",\"wall_seconds\":" << duration
              << ",\"games_per_second\":" << workers * games / duration
              << ",\"total_simulated_seconds\":" << simulated
              << ",\"aggregate_realtime_factor\":" << simulated / duration
              << ",\"per_worker_realtime_factor\":" << simulated / duration / workers << "}\n";
    return 0;
  }
  save(output / "bootstrap-easy.policy", easy);
  save(output / "bootstrap-normal.policy", normal);
  save(output / "bootstrap-hard.policy", hard);
  std::vector<BotPolicy> population(populationSize, normal), hall;
  std::normal_distribution<float> mutation(0, 1);
  for (int i = 1; i < populationSize; ++i)
    for (float &w : population[i].weights)
      w = std::clamp(w + .08f * mutation(rng), -20.f, 20.f);
  std::ofstream log(output / "generations.csv");
  log << "generation,elapsed_seconds,games,best_reward,best_win_rate,mean_"
         "reward,mutation_sigma,winning_seconds_left,validation_wins,validation_winning_seconds_"
         "left\n";
  BotPolicy champion = normal;
  double championScore = -1;
  Score championMetrics;
  std::size_t generation = 0, totalGames = 0;
  const unsigned validationSeed = 0x80000000u | (seed & 0x0fffffffu);
  // Selection seeds, recurring validation seeds, and final test seeds are
  // disjoint.
  while (std::chrono::duration<double>(Clock::now() - begin).count() < seconds) {
    const unsigned selectionSeed =
        0x10000000u | ((seed + unsigned(generation) * 15485863u) & 0x0fffffffu);
    const BotPolicy *opponent = hall.empty() ? &hard : &hall[(generation / 5) % hall.size()];
    auto scores = batch(population, games, selectionSeed, opponent, workers);
    totalGames += population.size() * games;
    std::vector<int> order(populationSize);
    std::iota(order.begin(), order.end(), 0);
    std::stable_sort(order.begin(), order.end(),
                     [&](int a, int b) { return stronger(scores[a], scores[b]); });
    double average = 0;
    for (const auto &s : scores)
      average += s.reward / games / populationSize;
    const float sigma = .025f + .065f * float((generation % 24) / 23.);
    const auto &best = scores[order[0]];
    log << generation << ',' << std::chrono::duration<double>(Clock::now() - begin).count() << ','
        << totalGames << ',' << best.reward / games << ',' << double(best.wins) / games << ','
        << average << ',' << sigma << ',' << best.winningSecondsLeft << ',' << championMetrics.wins
        << ',' << championMetrics.winningSecondsLeft << '\n';
    log.flush();
    if (generation % 10 == 0) {
      std::vector<BotPolicy> finalists{champion, population[order[0]], population[order[1]],
                                       population[order[2]]};
      auto validation = batch(finalists, 96, validationSeed, &hard, workers);
      totalGames += 96 * finalists.size();
      int selected = 0;
      for (int i = 1; i < 4; ++i)
        if (stronger(validation[i], validation[selected]))
          selected = i;
      champion = finalists[selected];
      championMetrics = validation[selected];
      championScore = validation[selected].reward / 96;
      save(output / "champion.policy", champion);
      save(output / ("generation-" + std::to_string(generation) + ".policy"), champion);
      if (hall.size() == 12)
        hall.erase(hall.begin());
      hall.push_back(champion);
      std::cout << "generation=" << generation
                << " elapsed=" << std::chrono::duration<double>(Clock::now() - begin).count()
                << " games=" << totalGames << " validation_reward=" << championScore
                << " validation_wins=" << validation[selected].wins << "/96"
                << " mean_win_seconds="
                << (championMetrics.wins
                        ? RoundLimit - championMetrics.winningSecondsLeft / championMetrics.wins
                        : 0)
                << "\n"
                << std::flush;
    }
    std::vector<BotPolicy> next;
    for (int i = 0; i < 6; ++i)
      next.push_back(population[order[i]]);
    next[0] = champion;
    while (int(next.size()) < populationSize) {
      const BotPolicy &a = population[order[rng() % 12]], &b = population[order[rng() % 12]];
      BotPolicy child = a;
      // Blend whole neurons rather than tearing apart individual connections.
      for (int n = 0; n < BotPolicy::Hidden; ++n)
        if (rng() % 2)
          for (int j = 0; j <= BotPolicy::Inputs; ++j)
            child.weights[n * (BotPolicy::Inputs + 1) + j] =
                b.weights[n * (BotPolicy::Inputs + 1) + j];
      for (float &w : child.weights)
        if (rng() % 4 == 0)
          w = std::clamp(w + sigma * mutation(rng), -20.f, 20.f);
      next.push_back(child);
    }
    population.swap(next);
    ++generation;
  }
  const unsigned finalSeed = 0xc0000000u | (seed & 0x0fffffffu);
  // Difficulty models retain the learned network, blended with the gentler
  // starting policies. Runtime reaction intervals provide a second distinction.
  BotPolicy learnedEasy = easy, learnedNormal = normal;
  for (int i = 0; i < BotPolicy::Weights; ++i) {
    learnedEasy.weights[i] = .65f * easy.weights[i] + .35f * champion.weights[i];
    learnedNormal.weights[i] = .35f * normal.weights[i] + .65f * champion.weights[i];
  }
  if (ordinaryStage)
    learnedNormal = champion;
  std::vector<BotPolicy> finalCandidates{learnedEasy, learnedNormal, hard, champion};
  // Final test data is never used for selecting between evolved candidates.
  auto finalScores = batch(finalCandidates, validationGames, finalSeed, &hard, workers,
                           ordinaryStage ? std::vector<int>{0, 1, 2, 2} : std::vector<int>{});
  Score baseline = evaluate(nullptr, validationGames, finalSeed, &hard);
  const auto &trained = finalScores[3];
  const bool mediumTarget = finalScores[1].wins * 2 >= validationGames;
  const bool hardTarget = trained.wins == validationGames;
  const bool accepted =
      ordinaryStage ? mediumTarget && hardTarget
                    : trained.reward >= finalScores[2].reward && trained.wins >= baseline.wins;
  std::array<BotPolicy, 3> selected{{learnedEasy, learnedNormal, champion}};
  save(output / "easy.policy", selected[0]);
  save(output / "normal.policy", selected[1]);
  save(output / "hard.policy", selected[2]);
  header(output / "trained.hpp", selected, accepted);
  std::ofstream report(output / "report.json");
  report << "{\"format_version\":1,\"inputs\":" << BotPolicy::Inputs
         << ",\"hidden\":" << BotPolicy::Hidden << ",\"outputs\":" << BotPolicy::Outputs
         << ",\"parameters\":" << BotPolicy::Weights << ",\"model_bytes\":" << sizeof(BotPolicy)
         << ",\"seed\":" << seed << ",\"workers\":" << workers << ",\"generations\":" << generation
         << ",\"training_games\":" << totalGames
         << ",\"elapsed_seconds\":" << std::chrono::duration<double>(Clock::now() - begin).count()
         << ",\"ordinary_stage\":" << (ordinaryStage ? "true" : "false")
         << ",\"medium_target_met\":" << (mediumTarget ? "true" : "false")
         << ",\"hard_target_met\":" << (hardTarget ? "true" : "false")
         << ",\"accepted\":" << (accepted ? "true" : "false")
         << ",\"test_games_per_policy\":" << validationGames
         << ",\"baseline_wins\":" << baseline.wins << ",\"policies\":[";
  for (int i = 0; i < 4; ++i) {
    if (i)
      report << ',';
    report << "{\"name\":\""
           << (i == 0   ? "easy"
               : i == 1 ? "normal"
               : i == 2 ? "bootstrap-hard"
                        : "evolved-hard")
           << "\",\"wins\":" << finalScores[i].wins
           << ",\"winning_seconds_left\":" << finalScores[i].winningSecondsLeft
           << ",\"reward\":" << finalScores[i].reward / validationGames
           << ",\"deaths\":" << finalScores[i].deaths
           << ",\"eliminations\":" << finalScores[i].kills
           << ",\"powerups\":" << finalScores[i].pickups
           << ",\"missed_opportunities\":" << finalScores[i].missed
           << ",\"trapped_events\":" << finalScores[i].trapped
           << ",\"reversals\":" << finalScores[i].reversals
           << ",\"mean_survival_seconds\":" << finalScores[i].survival / validationGames << '}';
  }
  report << "]}\n";
  // Read back exported files before reporting a completed run.
  load(output / "easy.policy");
  load(output / "normal.policy");
  load(output / "hard.policy");
  std::cout << "DONE accepted=" << accepted << " evolved_wins=" << trained.wins
            << " baseline_wins=" << baseline.wins << " report=" << output / "report.json" << '\n';
  return 0;
} catch (const std::exception &e) {
  std::cerr << e.what() << '\n';
  return 1;
}
