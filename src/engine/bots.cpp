#include "arena.hpp"
#include "geometry.hpp"
#include <algorithm>
#include <cmath>
#include <limits>
#include <vector>
namespace skirmish {
template <int N> float BrainHead<N>::operator()(const std::array<float, N> &f) const {
  float score = 0;
  for (int i = 0; i < N; ++i)
    score += linear[i] * f[i];
  for (int h = 0; h < BrainHidden; ++h) {
    if (out[h] == 0)
      continue;
    float sum = bias[h];
    for (int i = 0; i < N; ++i)
      sum += hidden[h][i] * f[i];
    score += out[h] * std::tanh(sum);
  }
  return score;
}
template struct BrainHead<MoveFeatures>;
template struct BrainHead<BombFeatures>;
// Bot control: a rule-based planner finds every route that is safe from the
// threats the bot can perceive; a learned BotBrain scores the destinations and
// the option of bombing now. Skill only changes perception and execution.
namespace {
constexpr int Cells = Width * Height;
constexpr double Never = std::numeric_limits<double>::infinity();

// When a tile is lethal, in seconds from now. Spike tiles repeat, so a route
// may cross them between cycles but a bot never stops on one.
struct Window {
  double from = Never, until = -Never;
  bool recurring = false;
  void add(double start, double end) {
    from = std::min(from, start);
    until = std::max(until, end);
  }
};
using Danger = std::array<Window, Cells>;

struct Skill {
  double think;       // seconds between fresh decisions
  double noise;       // spread added to destination scores
  double misjudge;    // chance per decision to overlook chain reactions
  double reckless;    // chance to bomb without checking for an escape
  double enemyWeight; // attention paid to opponents
  double cooldown;    // minimum seconds between own bombs
  double reaction;    // age before an opponent's new bomb is noticed
  double margin;      // timing safety around predicted blasts
};
// Below 100% a bot makes a beginner's mistakes, more often the lower it goes.
Skill skillFor(int percent) {
  const double s = std::clamp(percent, 0, MaxBotSkill) / 100., miss = 1 - s;
  if (s <= 1)
    return {.12 + .38 * miss, 1.5 * miss, .5 * std::pow(miss, 1.5), .15 * miss * miss,
            .3 + .7 * s,      1.6 * miss, .2 + 1.0 * miss,          .2};
  const double hardcore = (s - 1) / .1; // 100% -> 0, 110% -> 1
  return {.12 - .06 * hardcore, 0, 0, 0, 1, 0, .2 * (1 - hardcore), .2 - .05 * hardcore};
}

struct Search {
  std::array<int, Cells> first, depth; // first step direction; -1 origin, -2 unreached
  std::vector<int> reached;            // breadth-first order, origin first
};

class Planner {
public:
  Planner(const Arena &arena, int id, const Skill &skill, bool chains)
      : a(arena), id(id), skill(skill), chains(chains) {
    blocked.fill(false);
    for (const auto &b : a.bombs)
      if (b.owner == id || a.observed(id, b.x, b.y))
        blocked[cell(b.x, b.y)] = true;
    for (const auto &q : a.players)
      if (q.alive && q.id != id && a.teams[q.id] != a.teams[id] && a.observed(id, q.x, q.y))
        enemies.push_back(q.id);
  }
  const Arena &a;
  const int id;
  const Skill skill;
  const bool chains;
  std::array<bool, Cells> blocked;
  std::vector<int> enemies;

  bool perceives(const Bomb &b) const {
    return b.owner == id ||
           (a.observed(id, b.x, b.y) && a.time - (b.at - Fuse) >= skill.reaction - 1e-9);
  }
  Danger danger(const Bomb *extra = nullptr) const {
    Danger d{};
    std::vector<Bomb> known;
    for (const auto &b : a.bombs)
      if (perceives(b))
        known.push_back(b);
    if (extra)
      known.push_back(*extra);
    std::vector<std::vector<int>> blasts;
    std::vector<double> at;
    for (const auto &b : known) {
      blasts.push_back(a.blastCells(b));
      at.push_back(a.fire.count(cell(b.x, b.y)) ? a.time : b.at);
    }
    // A blast reaching another bomb detonates it early; relax until stable.
    for (bool changed = chains; changed;) {
      changed = false;
      for (std::size_t i = 0; i < known.size(); ++i)
        for (std::size_t j = 0; j < known.size(); ++j)
          if (at[i] < at[j] &&
              std::count(blasts[i].begin(), blasts[i].end(), cell(known[j].x, known[j].y))) {
            at[j] = at[i];
            changed = true;
          }
    }
    for (std::size_t i = 0; i < known.size(); ++i)
      for (int c : blasts[i]) // A fourth crack turns ice into a hole for good.
        d[c].add(at[i] - a.time, a.theme == Theme::Ice && a.iceHits[c] >= 3
                                     ? Never
                                     : at[i] - a.time + FireDuration);
    // Dunes: a worm may follow a blast. Until it shows its direction, the
    // blast centre and its neighbours stay risky for as long as it could take.
    if (a.theme == Theme::Desert) {
      const double latest = WormApproach * std::max(Width, Height) + (3 + WormBody) * WormStep;
      for (std::size_t i = 0; i < known.size(); ++i) {
        const double surfaces = at[i] - a.time + WormDelay;
        for (int dir = -1; dir < 4; ++dir) {
          const int x = known[i].x + (dir < 0 ? 0 : dx[dir]),
                    y = known[i].y + (dir < 0 ? 0 : dy[dir]);
          if (x >= 0 && y >= 0 && x < Width && y < Height)
            d[cell(x, y)].add(surfaces, at[i] - a.time + latest);
        }
      }
      for (const auto &w : a.worms)
        for (int i = 0; i < 3; ++i)
          if (w.cells[i] >= 0)
            d[w.cells[i]].add(w.window(i)[0] - a.time, w.window(i)[1] - a.time);
    }
    for (const auto &[c, end] : a.fire)
      if (a.observed(id, c % Width, c / Width))
        d[c].add(0, end - a.time);
    // Only announced hazards: bots never peek at the hidden collapse order.
    for (std::size_t i = a.consumed; a.theme != Theme::Jungle && i < a.hazardCells.size(); ++i) {
      const auto &h = a.hazardCells[i];
      if (h.at - a.warningDuration() > a.time)
        break;
      d[h.cell].add(h.at - a.time, Never);
    }
    for (const auto &trap : a.spikes) {
      const auto window = a.spikeWindow(trap);
      d[trap.cell].add(std::max(0., window[0]), window[1]);
      d[trap.cell].recurring = true;
    }
    return d;
  }
  bool passable(int from, int to) const {
    const int x = to % Width, y = to / Width;
    if (blocked[to])
      return false;
    if (a.tile(x, y) == Floor)
      return true;
    // A closed one-way door opens for whoever waits on its trigger tile.
    return std::any_of(a.doors.begin(), a.doors.end(), [&](const Door &door) {
      return door.cell == to && door.trigger == from && a.tile(x, y) == Solid;
    });
  }
  // Arrival at a tile after `steps` moves; the body overlaps it one step
  // before and after the centre.
  bool crossable(const Window &w, int steps, double speed) const {
    return w.from - skill.margin >= (steps + 1) / speed ||
           w.until + skill.margin <= (steps - 1) / speed;
  }
  // Belts carry a waiting player away, so bots only cross them.
  bool restable(int c, const Window &w, int steps, double speed) const {
    return !w.recurring && !a.conveyors[c] &&
           (w.from == Never || w.until + skill.margin <= (steps - 1) / speed);
  }
  // Where each final hazard ends, as any player learns from the map: the
  // centre for edge-first collapses, the rim for the black hole and the
  // temple flood, the far edge from where the avalanche enters.
  int refugeDistance(int x, int y) const {
    const int centre = std::abs(x - Width / 2) + std::abs(y - Height / 2);
    switch (a.theme) {
    case Theme::Lab:
    case Theme::Jungle:
      return Width / 2 + Height / 2 - centre;
    case Theme::Ice:
      return dx[a.avalancheDirection] > 0   ? Width - 1 - x
             : dx[a.avalancheDirection] < 0 ? x
             : dy[a.avalancheDirection] > 0 ? Height - 1 - y
                                            : y;
    default:
      return centre;
    }
  }
  Search search(const Danger &d, int origin, double speed, int extraBlock = -1) const {
    Search s;
    s.first.fill(-2);
    s.depth.fill(0);
    s.first[origin] = -1;
    s.reached.push_back(origin);
    for (std::size_t i = 0; i < s.reached.size(); ++i) {
      const int c = s.reached[i], x = c % Width, y = c / Width;
      for (int dir = 0; dir < 4; ++dir) {
        const int nx = x + dx[dir], ny = y + dy[dir];
        if (nx < 0 || ny < 0 || nx >= Width || ny >= Height)
          continue;
        const int n = cell(nx, ny);
        if (s.first[n] != -2 || n == extraBlock || !passable(c, n) ||
            !crossable(d[n], s.depth[c] + 1, speed))
          continue;
        s.first[n] = c == origin ? dir : s.first[c];
        s.depth[n] = s.depth[c] + 1;
        s.reached.push_back(n);
      }
    }
    return s;
  }
  // Threats plus one more bomb (its own chain reactions are not re-derived).
  Danger plus(const Danger &d, const Bomb &b) const {
    Danger out = d;
    for (int c : a.blastCells(b))
      out[c].add(b.at - a.time, b.at - a.time + FireDuration);
    return out;
  }
  int safeTiles(const Danger &d, int origin, double speed, int extraBlock = -1) const {
    const auto s = search(d, origin, speed, extraBlock);
    return int(std::count_if(s.reached.begin(), s.reached.end(),
                             [&](int c) { return restable(c, d[c], s.depth[c], speed); }));
  }
  // Defence: opponents who could walk to a spot and bomb us in at tile c.
  int exposure(const Danger &d, int c, double speed) const {
    const int x = c % Width, y = c / Width;
    int count = 0;
    for (int e : enemies) {
      const auto &q = a.players[e];
      const int qx = tileCoordinate(q.x), qy = tileCoordinate(q.y);
      const int active = int(std::count_if(a.bombs.begin(), a.bombs.end(),
                                           [&](const Bomb &b) { return b.owner == e; }));
      if (active >= q.capacity || std::abs(qx - x) + std::abs(qy - y) > q.range + 4)
        continue;
      const auto reach = search(d, cell(qx, qy), q.speed);
      for (int t : reach.reached) {
        if (reach.depth[t] > 4)
          break;
        const int tx = t % Width, ty = t / Width;
        if ((tx != x && ty != y) || std::abs(tx - x) + std::abs(ty - y) > q.range)
          continue;
        const Bomb bomb{-1, e, tx, ty, q.range, a.time + reach.depth[t] / q.speed + Fuse};
        const auto cells = a.blastCells(bomb);
        if (std::find(cells.begin(), cells.end(), c) != cells.end() &&
            safeTiles(plus(d, bomb), c, speed, t) == 0) {
          ++count;
          break;
        }
      }
    }
    return count;
  }
  // Attack: the share of each nearby opponent's safe tiles a bomb removes.
  double squeeze(const Danger &d, const Bomb &bomb, const std::vector<int> &before) const {
    const auto after = plus(d, bomb);
    double total = 0;
    for (std::size_t i = 0; i < enemies.size(); ++i) {
      const auto &q = a.players[enemies[i]];
      const int qx = tileCoordinate(q.x), qy = tileCoordinate(q.y);
      if (before[i] == 0 || std::abs(qx - bomb.x) + std::abs(qy - bomb.y) > bomb.range + 3)
        continue;
      total += double(before[i] - safeTiles(after, cell(qx, qy), q.speed, cell(bomb.x, bomb.y))) /
               before[i];
    }
    return total;
  }
  bool trapped(const Danger &d, const Player &q) const {
    const auto s = search(d, cell(tileCoordinate(q.x), tileCoordinate(q.y)), q.speed);
    return std::none_of(s.reached.begin(), s.reached.end(),
                        [&](int c) { return restable(c, d[c], s.depth[c], q.speed); });
  }
  struct Targets {
    int crates = 0, enemies = 0;
  };
  Targets targets(int x, int y, int range) const {
    Targets t;
    for (int dir = 0; dir < 4; ++dir)
      for (int step = dir ? 1 : 0; step <= range; ++step) {
        const int tx = x + dx[dir] * step, ty = y + dy[dir] * step;
        const Tile tile = a.tile(tx, ty);
        if (tile == Solid)
          break;
        if (tile == Fragile) {
          ++t.crates;
          break;
        }
        for (int e : enemies)
          t.enemies += tileCoordinate(a.players[e].x) == tx && tileCoordinate(a.players[e].y) == ty;
      }
    return t;
  }
  // Opponents who could escape now but would have no safe tile after a bomb.
  int traps(const Bomb &bomb, const std::vector<bool> &alreadyTrapped) const {
    const auto d = danger(&bomb);
    int count = 0;
    for (std::size_t i = 0; i < enemies.size(); ++i) {
      const auto &q = a.players[enemies[i]];
      const int qx = tileCoordinate(q.x), qy = tileCoordinate(q.y);
      if (!alreadyTrapped[i] && std::abs(qx - bomb.x) + std::abs(qy - bomb.y) <= bomb.range + 3 &&
          trapped(d, q))
        ++count;
    }
    return count;
  }
  // The room feature saturates at twelve neighbours. Stop there; the rest
  // of the search cannot affect the policy, even in a completely open arena.
  int room(int origin) const {
    std::array<int, Cells> depth;
    depth.fill(-1);
    depth[origin] = 0;
    std::array<int, 13> queue{origin};
    int count = 1;
    for (int i = 0; i < count; ++i) {
      const int c = queue[i];
      if (depth[c] == 3)
        continue;
      for (int dir = 0; dir < 4; ++dir) {
        const int nx = c % Width + dx[dir], ny = c / Width + dy[dir], n = cell(nx, ny);
        if (nx >= 0 && ny >= 0 && nx < Width && ny < Height && depth[n] < 0 &&
            a.tile(nx, ny) == Floor && !blocked[n]) {
          depth[n] = depth[c] + 1;
          queue[count++] = n;
          if (count == int(queue.size()))
            return count - 1;
        }
      }
    }
    return count - 1;
  }
};

bool useful(const Player &p, Power kind) {
  return kind == Speed ? p.speed < 10 : kind == Range ? p.range < 6 : p.capacity < 3;
}
} // namespace

// Training observation: a different tile with a safe route and room to wait.
// Use the same public warnings and movement constraints as a bot decision.
bool Arena::hasHazardEscape(int id) const {
  const auto &p = players.at(id);
  if (!p.alive)
    return false;
  const Skill skill = skillFor(botSkill[id]);
  const Planner plan(*this, id, skill, true);
  const int origin = cell(tileCoordinate(p.x), tileCoordinate(p.y));
  const Danger danger = plan.danger();
  if (!plan.crossable(danger[origin], 0, p.speed))
    return false;
  const Search routes = plan.search(danger, origin, p.speed);
  return std::any_of(routes.reached.begin(), routes.reached.end(), [&](int c) {
    return c != origin && plan.restable(c, danger[c], routes.depth[c], p.speed);
  });
}

void Arena::setBotSkill(int percent) {
  botSkill.fill(std::clamp(percent, 0, MaxBotSkill));
}

// Aggression on top of the brain's destination scores (bombing stays with the
// brain: pushing it made bots blow themselves up more, not win more). The
// features carry the bot's attention to opponents, so weaker bots attack less.
float Arena::attackMove(const std::array<float, MoveFeatures> &f) const {
  return float(botAggression) * (1.5f * f[MoveEnemiesInLine] + 2.5f * f[MoveTraps] +
                                 2.f * f[MoveSqueeze] - .8f * f[MoveEnemyDistance]);
}
void Arena::bots() {
  for (int id = 0; id < 4; ++id) {
    auto &p = players[id];
    if (!p.alive || !botControlled[id])
      continue;
    if (p.frozen) { // Break out of the ice; nothing else is possible meanwhile.
      move(id, p.travelX ? p.travelX : 1, p.travelX ? 0 : p.travelY);
      continue;
    }
    // Finish each step at a tile centre before choosing the next one.
    if (p.botTargetX >= 0) {
      const Tile ahead = tile(p.botTargetX, p.botTargetY);
      if ((ahead == Void || ahead == Hazard ||
           (observed(id, p.botTargetX, p.botTargetY) &&
            fire.count(cell(p.botTargetX, p.botTargetY)))) &&
          p.botPreviousCell >= 0) {
        const int backX = p.botPreviousCell % Width, backY = p.botPreviousCell / Width;
        if (tile(backX, backY) == Floor &&
            (!observed(id, backX, backY) || !fire.count(p.botPreviousCell))) {
          p.botTargetX = backX;
          p.botTargetY = backY;
        }
      }
      const double mx = p.botTargetX - p.x, my = p.botTargetY - p.y;
      // A belt drifts a rider a little every step, so close enough counts there;
      // otherwise a bot holding a belt tile would never arrive (and never think).
      const bool belt =
          theme == Theme::Lab && conveyors[cell(tileCoordinate(p.x), tileCoordinate(p.y))];
      if (std::hypot(mx, my) > (belt ? .05 : .001)) {
        move(id, std::clamp(mx / (p.speed * SimulationStep), -1., 1.),
             std::clamp(my / (p.speed * SimulationStep), -1., 1.));
        if (canOccupy(id, p.x + p.inputX * p.speed * SimulationStep,
                      p.y + p.inputY * p.speed * SimulationStep))
          continue;
      }
      p.botTargetX = -1;
    }
    move(id, 0, 0);

    const Skill skill = skillFor(botSkill[id]);
    const int px = tileCoordinate(p.x), py = tileCoordinate(p.y), origin = cell(px, py);
    const Planner plan(*this, id, skill, skill.misjudge == 0 || random() >= skill.misjudge);
    Danger threat = plan.danger();
    Search routes = plan.search(threat, origin, p.speed);
    const bool goalStillSafe =
        p.botGoal >= 0 && routes.first[p.botGoal] != -2 &&
        plan.restable(p.botGoal, threat[p.botGoal], routes.depth[p.botGoal], p.speed);
    // Between decisions keep heading for the chosen goal while it stays safe.
    if (time < p.nextThink && goalStillSafe) {
      const int dir = routes.first[p.botGoal];
      if (dir >= 0) {
        p.botPreviousCell = origin;
        move(id, dx[dir], dy[dir]);
      }
      p.botTargetX = px + (dir >= 0 ? dx[dir] : 0);
      p.botTargetY = py + (dir >= 0 ? dy[dir] : 0);
      continue;
    }
    p.nextThink = time + skill.think * (.8 + .4 * random());
    const BotBrain &brain = *brains[id];
    const double phase = time / RoundLimit;
    const float power =
        float(((p.range - 2) / 4. + (p.capacity - 1) / 2. + (p.speed - 6.25) / 3.75) / 3);
    const float rivals = plan.enemies.size() / 3.f;

    std::vector<bool> alreadyTrapped;
    std::vector<int> enemySafe;
    for (int e : plan.enemies) {
      const auto &q = players[e];
      enemySafe.push_back(
          plan.safeTiles(threat, cell(tileCoordinate(q.x), tileCoordinate(q.y)), q.speed));
      alreadyTrapped.push_back(enemySafe.back() == 0);
    }
    std::vector<int> hazards; // announced final-hazard tiles
    for (int c = 0; c < Cells; ++c)
      if (std::isinf(threat[c].until) && threat[c].from < Never)
        hazards.push_back(c);
    int cratesLeft = 0;
    for (const auto &row : grid)
      cratesLeft += int(std::count(row.begin(), row.end(), Fragile));
    int activeBombs = 0;
    for (const auto &b : bombs)
      activeBombs += b.owner == id;
    const auto nearestEnemy = [&](int x, int y) {
      int best = 20;
      for (int e : plan.enemies)
        best = std::min(best, std::abs(tileCoordinate(players[e].x) - x) +
                                  std::abs(tileCoordinate(players[e].y) - y));
      return best;
    };
    const auto restCount = [&](const Danger &d, const Search &s, double &soonest) {
      int count = 0;
      soonest = Never;
      for (int c : s.reached)
        if (plan.restable(c, d[c], s.depth[c], p.speed)) {
          ++count;
          soonest = std::min(soonest, s.depth[c] / p.speed);
        }
      return count;
    };

    // Bomb now? Only with a target and a verified escape route.
    if (threat[origin].from == Never && time >= p.nextBombAt && activeBombs < p.capacity &&
        tile(px, py) == Floor &&
        std::none_of(
            bombs.begin(), bombs.end(), [&](const Bomb &b) { return b.x == px && b.y == py; })) {
      const Bomb proposal{-1, id, px, py, p.range, time + Fuse};
      const auto hit = plan.targets(px, py, p.range);
      const int trapped = hit.enemies || nearestEnemy(px, py) <= p.range + 3
                              ? plan.traps(proposal, alreadyTrapped)
                              : 0;
      if (hit.crates || hit.enemies || trapped) {
        const Danger after = plan.danger(&proposal);
        Search escape = plan.search(after, origin, p.speed);
        double soonest;
        const int escapes = restCount(after, escape, soonest);
        if (escapes || random() < skill.reckless) {
          int chained = 0;
          for (int c : blastCells(proposal))
            for (const auto &b : bombs)
              chained += cell(b.x, b.y) == c && plan.perceives(b);
          std::array<float, BombFeatures> f{};
          f[BombBias] = 1;
          f[BombCrates] = hit.crates / 4.f;
          f[BombEnemies] = float(skill.enemyWeight * hit.enemies / 3);
          f[BombTraps] = float(skill.enemyWeight * trapped / 3);
          f[BombSlack] = float(std::max(0., Fuse - soonest) / Fuse);
          f[BombActive] = float(activeBombs) / p.capacity;
          f[BombPhase] = float(phase);
          f[BombEnemyNear] = nearestEnemy(px, py) / 10.f;
          f[BombEscapes] = std::min(escapes, 20) / 20.f;
          f[BombChains] = chained / 2.f;
          f[BombCratesLeft] = std::min(cratesLeft, 40) / 40.f;
          f[BombPower] = power;
          f[BombRivals] = rivals;
          f[BombSqueeze] = float(skill.enemyWeight * plan.squeeze(threat, proposal, enemySafe));
          if (brain.bomb(f) > 0 && place(id)) {
            p.nextBombAt = time + skill.cooldown;
            threat = after;
            routes = std::move(escape);
          }
        }
      }
    }

    // Choose a destination among tiles that are safe to wait on.
    struct Option {
      int cell;
      std::array<float, MoveFeatures> f;
      double noise, score;
    };
    std::vector<Option> options;
    int best = -1;
    double bestScore = -Never;
    const int trapReach = botSkill[id] > 100 ? 8 : 5;
    for (int c : routes.reached) {
      const int x = c % Width, y = c / Width, steps = routes.depth[c];
      if (!plan.restable(c, threat[c], steps, p.speed))
        continue;
      const auto hit = plan.targets(x, y, p.range);
      int trapped = 0;
      if (hit.enemies && steps <= trapReach)
        trapped =
            plan.traps({-1, id, x, y, p.range, time + steps / p.speed + Fuse}, alreadyTrapped);
      int open = 0;
      for (int dir = 0; dir < 4; ++dir)
        open += tile(x + dx[dir], y + dy[dir]) == Floor;
      int hazardNear = 0, hazardFar = 10;
      for (int h : hazards) {
        const int distance = std::abs(h % Width - x) + std::abs(h / Width - y);
        hazardNear += distance <= 2;
        hazardFar = std::min(hazardFar, distance);
      }
      std::array<float, MoveFeatures> f{};
      f[MoveBias] = 1;
      f[MoveDistance] = steps / 10.f;
      f[MoveCrates] = hit.crates / 4.f;
      f[MoveEnemiesInLine] = float(skill.enemyWeight * hit.enemies / 3);
      f[MoveTraps] = float(skill.enemyWeight * trapped / 3);
      for (const auto &pickup : pickups)
        f[MovePowerUp] +=
            cell(pickup.x, pickup.y) == c && observed(id, x, y) && useful(p, pickup.kind);
      f[MoveOpenness] = open / 4.f;
      f[MoveRoom] = plan.room(c) / 12.f;
      f[MoveEnemyDistance] = float(skill.enemyWeight * nearestEnemy(x, y) / 10);
      f[MoveLateRefuge] = float(phase * plan.refugeDistance(x, y) / 10.);
      f[MoveHazardNear] = std::min(hazardNear, 8) / 8.f;
      f[MoveHazardFar] = hazardFar / 10.f;
      f[MoveCommitment] = c == p.botGoal;
      f[MoveBacktrack] = c != origin && cell(px + dx[routes.first[c]], py + dy[routes.first[c]]) ==
                                            p.botPreviousCell;
      f[MovePower] = power;
      f[MoveRivals] = rivals;
      if (steps <= trapReach && nearestEnemy(x, y) <= p.range + 3)
        f[MoveSqueeze] =
            float(skill.enemyWeight *
                  plan.squeeze(threat, {-1, id, x, y, p.range, time + steps / p.speed + Fuse},
                               enemySafe));
      double noise = 0;
      if (skill.noise > 0) // Box-Muller normal noise
        noise = skill.noise * std::sqrt(-2 * std::log(1 - random())) *
                std::cos(6.283185307179586 * random());
      if (c == origin && theme == Theme::Ice && p.stillFor > 2.5)
        noise -= 100; // Keep moving before the cold freezes you.
      // No camping before the hazard: after loitering around one spot for a
      // while, go somewhere at least two tiles away from it.
      if (std::abs(x - p.anchorX) + std::abs(y - p.anchorY) < 2 && p.idleFor > botPatience &&
          time < HazardStart)
        noise -= 100;
      options.push_back({c, f, noise, brain.move(f) + attackMove(f) + noise});
    }
    // Defence is costly to evaluate, so only the leading options are checked
    // for opponents who could bomb the bot in.
    const std::size_t shortlist = std::min<std::size_t>(options.size(), 6);
    std::partial_sort(options.begin(), options.begin() + shortlist, options.end(),
                      [](const Option &l, const Option &r) { return l.score > r.score; });
    for (std::size_t i = 0; i < shortlist; ++i) {
      auto &o = options[i];
      o.f[MoveExposure] = float(skill.enemyWeight * plan.exposure(threat, o.cell, p.speed) / 3);
      o.score = brain.move(o.f) + attackMove(o.f) + o.noise;
    }
    for (const auto &o : options)
      if (o.score > bestScore) {
        bestScore = o.score;
        best = o.cell;
      }
    if (best < 0) // Nowhere is safe: stay ahead of the danger as long as possible.
      for (int c : routes.reached) {
        const double score = threat[c].from - routes.depth[c] / p.speed;
        if (score > bestScore) {
          bestScore = score;
          best = c;
        }
      }
    p.botGoal = best;
    if (best >= 0 && best != origin) {
      const int dir = routes.first[best];
      p.botPreviousCell = origin;
      p.botTargetX = px + dx[dir];
      p.botTargetY = py + dy[dir];
      move(id, dx[dir], dy[dir]);
    } else { // Hold the tile centre: a target also stops coasting on ice.
      p.botTargetX = px;
      p.botTargetY = py;
    }
  }
}
} // namespace skirmish
