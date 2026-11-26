#include "arena.hpp"
#include "geometry.hpp"
#include <algorithm>
#include <cmath>
#include <iomanip>
#include <limits>
#include <locale>
#include <set>
#include <sstream>
#include <tuple>
namespace skirmish {
// Bot perception, danger estimation and rule/neural bot control.
double Arena::danger(int x, int y, int observer) const {
  if (tile(x, y) == Void || tile(x, y) == Hazard ||
      (observed(observer, x, y) && fire.count(cell(x, y))))
    return 10;
  double value = 0;
  if (floodFront(x, y))
    value = std::max(value, 3 / std::max(.15, nextFloodAt - time));
  for (const auto &trap : spikes)
    if (trap.cell == cell(x, y) && spikeState(trap) != SpikeState::Down)
      value = std::max(value, spikeState(trap) == SpikeState::Raised ? 10. : 3.);
  for (std::size_t i = consumed; i < hazardCells.size(); ++i) {
    const auto &h = hazardCells[i];
    if (h.at - warningDuration() > time)
      break;
    if (h.cell == cell(x, y))
      value = std::max(value, 3 / std::max(.15, h.at - time));
  }
  for (auto b : bombs) {
    if (b.owner != observer && !observed(observer, b.x, b.y))
      continue;
    auto cells = blastCells(b);
    if (std::find(cells.begin(), cells.end(), cell(x, y)) != cells.end())
      value = std::max(value, 3 / std::max(.15, b.at - time));
  }
  return value;
}
BotPolicy::Observation Arena::botObservation(int id, int x, int y, int distance) const {
  const auto &p = players[id];
  BotPolicy::Observation f{};
  f[0] = distance / 20.f;
  f[1] = cell(x, y) == p.botPreviousCell;
  for (const auto &pickup : pickups)
    if (observed(id, pickup.x, pickup.y) && pickup.x == x && pickup.y == y)
      f[2] = pickup.kind == Speed   ? p.speed < 10
             : pickup.kind == Range ? p.range < 6
                                    : p.capacity < 3;
  int crates = 0, hits = 0, neighbours = 0;
  for (int d = 0; d < 4; ++d) {
    neighbours += tile(x + dx[d], y + dy[d]) == Floor;
    for (int step = 1; step <= p.range; ++step) {
      const int tx = x + dx[d] * step, ty = y + dy[d] * step;
      if (tile(tx, ty) == Solid)
        break;
      if (tile(tx, ty) == Fragile) {
        ++crates;
        break;
      }
      for (const auto &q : players)
        hits += q.alive && q.id != id && observed(id, q.x, q.y) && teams[q.id] != teams[id] &&
                tileCoordinate(q.x) == tx && tileCoordinate(q.y) == ty;
    }
  }
  f[3] = crates / 4.f;
  f[4] = hits / 3.f;
  f[6] = neighbours / 4.f;
  int opponentDistance = Width + Height, alive = 0;
  for (const auto &q : players)
    if (q.alive && q.id != id && observed(id, q.x, q.y)) {
      ++alive;
      opponentDistance = std::min(opponentDistance, std::abs(tileCoordinate(q.x) - x) +
                                                        std::abs(tileCoordinate(q.y) - y));
    }
  f[5] = opponentDistance / float(Width + Height);
  f[7] = p.range / 6.f;
  f[8] = p.speed / 10.f;
  f[9] = p.capacity / 3.f;
  int active = 0;
  for (const auto &b : bombs)
    active += b.owner == id;
  f[10] = (p.capacity - active) / 3.f;
  f[11] = time / RoundLimit;
  // Only announced collapse warnings are observations. No hidden future order.
  if (floodFront(x, y))
    f[12] = std::clamp(float(1 - (nextFloodAt - time) / warningDuration()), 0.f, 1.f);
  for (std::size_t i = consumed; i < hazardCells.size(); ++i) {
    const auto &h = hazardCells[i];
    if (h.at - warningDuration() > time)
      break;
    if (h.cell == cell(x, y))
      f[12] = std::clamp(float(1 - (h.at - time) / warningDuration()), 0.f, 1.f);
  }
  f[13] = observed(id, x, y) && fire.count(cell(x, y)) != 0;
  const int px = tileCoordinate(p.x), py = tileCoordinate(p.y);
  int originNeighbours = 0;
  for (int d = 0; d < 4; ++d)
    originNeighbours += tile(px + dx[d], py + dy[d]) == Floor;
  f[14] = originNeighbours / 4.f;
  f[15] = (std::abs(x - Width / 2) + std::abs(y - Height / 2)) / float(Width + Height);
  f[16] = alive / 3.f;
  f[17] = x == px && y == py;
  f[18] = active / 3.f;
  f[19] = (x - px) / float(Width);
  f[20] = (y - py) / float(Height);
  int pickupDistance = Width + Height;
  for (const auto &pickup : pickups)
    if (observed(id, pickup.x, pickup.y))
      pickupDistance = std::min(pickupDistance, std::abs(pickup.x - x) + std::abs(pickup.y - y));
  f[21] = pickupDistance / float(Width + Height);
  int remainingCrates = 0;
  for (const auto &row : grid)
    for (Tile t : row)
      remainingCrates += t == Fragile;
  f[22] = remainingCrates / float(Width * Height);
  f[23] = danger(x, y, id) > 0;
  return f;
}
std::array<float, BotTopology::Inputs> Arena::botContext(int id) const {
  std::array<float, BotTopology::Inputs> f{};
  for (int y = 0; y < Height; ++y)
    for (int x = 0; x < Width; ++x) {
      int at = 24 + cell(x, y) * 9;
      f[at] = float(tile(x, y) == Hazard ? Void : tile(x, y)) / 3;
      auto fireAt = fire.find(cell(x, y));
      f[at + 5] = observed(id, x, y) && fireAt != fire.end();
      if (observed(id, x, y) && fireAt != fire.end())
        f[at + 6] = std::clamp(float((fireAt->second - time) / FireDuration), 0.f, 1.f);
    }
  for (const auto &b : bombs) {
    if (b.owner != id && !observed(id, b.x, b.y))
      continue;
    int at = 24 + cell(b.x, b.y) * 9;
    f[at + 1] = 1;
    f[at + 2] = std::clamp(float((b.at - time) / Fuse), 0.f, 1.f);
    f[at + 3] = b.range / 6.f;
    f[at + 4] = (b.owner + 1) / 4.f;
  }
  for (const auto &pickup : pickups)
    if (observed(id, pickup.x, pickup.y))
      f[24 + cell(pickup.x, pickup.y) * 9 + 8] = (int(pickup.kind) + 1) / 3.f;
  for (std::size_t i = consumed; i < hazardCells.size(); ++i) {
    const auto &h = hazardCells[i];
    if (h.at - warningDuration() > time)
      break;
    f[24 + h.cell * 9 + 7] = std::clamp(float(1 - (h.at - time) / warningDuration()), 0.f, 1.f);
  }
  for (int i = 0; i < 4; ++i) {
    const auto &p = players[(id + i) % 4];
    if (i != 0 && !observed(id, p.x, p.y))
      continue;
    int at = 24 + Width * Height * 9 + i * 7;
    f[at] = p.alive;
    f[at + 1] = p.x / Width;
    f[at + 2] = p.y / Height;
    f[at + 3] = p.range / 6.f;
    f[at + 4] = p.speed / 10.f;
    f[at + 5] = p.capacity / 3.f;
    f[at + 6] = i == 0;
  }
  const auto &self = players[id];
  const int px = tileCoordinate(self.x), py = tileCoordinate(self.y);
  const int actionDx[4] = {0, 0, -1, 1}, actionDy[4] = {-1, 1, 0, 0};
  for (int d = 0; d < 4; ++d) {
    const int x = px + actionDx[d], y = py + actionDy[d], at = BotTopology::LegacyInputs + d * 8;
    const auto local = botObservation(id, x, y, 1);
    f[at] = tile(x, y) == Floor;
    f[at + 1] = observed(id, x, y) && fire.count(cell(x, y)) != 0;
    f[at + 2] = local[12];
    for (const auto &b : bombs)
      if ((b.owner == id || observed(id, b.x, b.y)) && b.x == x && b.y == y)
        f[at + 3] = 1;
    f[at + 4] = local[3];
    f[at + 5] = local[4];
    f[at + 6] = local[2];
    f[at + 7] = cell(x, y) == self.botPreviousCell;
  }
  return f;
}
void Arena::bots() {
  for (int id = 0; id < 4; ++id) {
    auto &p = players[id];
    if (!p.alive || !botControlled[id])
      continue;
    const int level = botLevels[id] >= 0 && botLevels[id] <= 2 ? botLevels[id] : int(difficulty);
    const double decisionInterval = level == 0 ? .25 : level == 1 ? .15 : .08;
    const double attackChance = level == 0 ? .12 : level == 1 ? .28 : .55;
    const double safetyMargin = level == 2 ? .25 : .4;

    if (botPolicies[id] && botPolicies[id]->topology && botPolicies[id]->topology->directControls) {
      // The network uses the same movement and placement API as a human.
      // No route search, bomb target gate, or escape validation intervenes.
      if (time < p.nextThink)
        continue;
      p.nextThink = time + decisionInterval;
      p.botTargetX = p.botTargetY = -1;
      const int px = tileCoordinate(p.x), py = tileCoordinate(p.y);
      const auto context = botContext(id);
      const auto action =
          botPolicies[id]->topology->evaluate(botObservation(id, px, py, 0), context.data());
      std::array<bool, 5> pressed{};
      for (int button = 0; button < 5; ++button) {
        const double probability =
            1 / (1 + std::exp(-std::clamp(double(action[button]), -80., 80.)));
        pressed[button] = random() < probability;
      }
      const int inputX = int(pressed[3]) - int(pressed[2]);
      const int inputY = int(pressed[1]) - int(pressed[0]);
      move(id, inputX, inputY);
      const int occupied = cell(px, py);
      if (occupied != p.botGoal) {
        p.botPreviousCell = p.botGoal;
        p.botGoal = occupied;
      }
      if (pressed[4])
        place(id);
      continue;
    }
    // Finish each step at its center before choosing the next corridor.
    if (p.botTargetX >= 0) {
      // A step can become unsafe after another bomb or a floor collapse.
      // Retreat along the same lane when the previous center is still safe.
      if ((tile(p.botTargetX, p.botTargetY) == Void ||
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
      if (std::hypot(mx, my) > .001) {
        move(id, std::clamp(mx / (p.speed * SimulationStep), -1., 1.),
             std::clamp(my / (p.speed * SimulationStep), -1., 1.));
        if (!canOccupy(id, p.x + p.inputX * p.speed * SimulationStep,
                       p.y + p.inputY * p.speed * SimulationStep))
          p.botTargetX = -1;
        else
          continue;
      }
      p.botTargetX = -1;
    }
    move(id, 0, 0);
    if (time < p.nextThink && danger(tileCoordinate(p.x), tileCoordinate(p.y), id) == 0)
      continue;
    std::array<float, BotTopology::Inputs> context{};
    if (botPolicies[id] && botPolicies[id]->topology)
      context = botContext(id);
    p.nextThink = time + decisionInterval;
    const int px = tileCoordinate(p.x), py = tileCoordinate(p.y), origin = cell(px, py);
    // Search beyond the first dangerous tile: escaping often requires crossing
    // several tiles in the same blast line before turning behind a wall.
    auto route = [&](bool escape) {
      // Build one threat map per search, including early chain detonations.
      // Search nodes then do O(1) lookups rather than tracing every bomb again.
      std::array<double, Width * Height> earliest;
      earliest.fill(std::numeric_limits<double>::infinity());
      for (std::size_t i = consumed; i < hazardCells.size(); ++i) {
        const auto &h = hazardCells[i];
        if (h.at - warningDuration() > time)
          break;
        earliest[h.cell] = h.at - time;
      }
      std::vector<std::vector<int>> blasts;
      std::vector<double> detonations;
      blasts.reserve(bombs.size());
      detonations.reserve(bombs.size());
      for (const auto &bomb : bombs) {
        blasts.push_back(bomb.owner == id || observed(id, bomb.x, bomb.y) ? blastCells(bomb)
                                                                          : std::vector<int>{});
        detonations.push_back(fire.count(cell(bomb.x, bomb.y)) ? time : bomb.at);
      }
      for (std::size_t pass = 0; pass < bombs.size(); ++pass) {
        bool changed = false;
        for (std::size_t i = 0; i < bombs.size(); ++i)
          for (std::size_t j = 0; j < bombs.size(); ++j)
            if (detonations[i] < detonations[j] &&
                std::find(blasts[i].begin(), blasts[i].end(), cell(bombs[j].x, bombs[j].y)) !=
                    blasts[i].end()) {
              detonations[j] = detonations[i];
              changed = true;
            }
        if (!changed)
          break;
      }
      for (std::size_t i = 0; i < blasts.size(); ++i)
        for (int c : blasts[i])
          earliest[c] = std::min(earliest[c], detonations[i] - time);
      std::array<int, Width * Height> first, depth;
      first.fill(-2);
      depth.fill(0);
      first[origin] = -1;
      std::array<int, Width * Height> queue{};
      int best = -1, bestDestination = -1;
      double bestScore = -std::numeric_limits<double>::infinity();
      // Chain reactions can threaten the origin before its local bomb fuse.
      escape = escape || std::isfinite(earliest[origin]);
      int tail = 1;
      queue[0] = origin;
      for (int i = 0; i < tail; ++i) {
        int c = queue[i], x = c % Width, y = c / Width;
        if (c != origin && earliest[c] > Fuse + FireDuration + safetyMargin && escape)
          return first[c];
        if ((c != origin || botPolicies[id]) && !escape && std::isinf(earliest[c])) {
          double score = .3 * random() - depth[c] * .8;
          // Avoid immediately undoing a move when another useful route exists.
          const int firstCell = first[c] >= 0 ? cell(px + dx[first[c]], py + dy[first[c]]) : origin;
          if (firstCell == p.botPreviousCell)
            score -= 2;
          for (const auto &pickup : pickups)
            if (observed(id, pickup.x, pickup.y) && cell(pickup.x, pickup.y) == c) {
              const bool useful = pickup.kind == Speed   ? p.speed < 10
                                  : pickup.kind == Range ? p.range < 6
                                                         : p.capacity < 3;
              if (useful)
                score += level == 0 ? 6 : 10;
            }
          // Prefer useful firing positions rather than random safe neighbours.
          for (int d = 0; d < 4; ++d)
            for (int step = 1; step <= p.range; ++step) {
              const int tx = x + dx[d] * step, ty = y + dy[d] * step;
              if (tile(tx, ty) == Solid)
                break;
              if (tile(tx, ty) == Fragile) {
                score += 2;
                break;
              }
              for (const auto &opponent : players)
                if (opponent.alive && opponent.id != id && observed(id, opponent.x, opponent.y) &&
                    teams[opponent.id] != teams[id] && tileCoordinate(opponent.x) == tx &&
                    tileCoordinate(opponent.y) == ty)
                  score += level == 0 ? 4 : level == 1 ? 8 : 12;
            }
          if (botPolicies[id]) {
            score = 12 * botPolicies[id]->evaluate(botObservation(id, x, y, depth[c]),
                                                   context.data())[0];
            score += .03 * random();
            if (firstCell == p.botPreviousCell && c != origin)
              score -= 1.5;
            if (c == p.botGoal && time < p.botGoalUntil)
              score += .6;
            if (c == origin)
              score -= .4;
          }
          if (score > bestScore) {
            bestScore = score;
            best = first[c];
            bestDestination = c;
          }
        }
        int offset = int(random() * 4);
        for (int j = 0; j < 4; ++j) {
          int d = (j + offset) % 4, nx = x + dx[d], ny = y + dy[d], n = cell(nx, ny);
          if (tile(nx, ny) != Floor || first[n] != -2 || (observed(id, nx, ny) && fire.count(n)))
            continue;
          bool blocked = false;
          for (const auto &b : bombs)
            if ((b.owner == id || observed(id, b.x, b.y)) && b.x == nx && b.y == ny)
              blocked = true;
          if (blocked)
            continue;
          const double arrival =
              (depth[c] + 1) * std::max(1. / p.speed, decisionInterval) + 1. / p.speed;
          blocked = earliest[n] <= arrival + safetyMargin;
          if (blocked)
            continue;
          first[n] = c == origin ? d : first[c];
          depth[n] = depth[c] + 1;
          queue[tail++] = n;
        }
      }
      if (!escape && botPolicies[id] && bestDestination >= 0 && p.botGoal != bestDestination) {
        p.botGoal = bestDestination;
        p.botGoalUntil = time + .8;
      }
      return escape ? -1 : best;
    };
    bool threatened = danger(px, py, id) > 0;
    int chosen = route(threatened);
    bool target = false;
    for (int c : blastCells({0, id, px, py, p.range, 0})) {
      if (tile(c % Width, c / Width) == Fragile)
        target = true;
      for (const auto &q : players)
        if (q.alive && q.id != id && observed(id, q.x, q.y) && teams[q.id] != teams[id] &&
            cell(tileCoordinate(q.x), tileCoordinate(q.y)) == c)
          target = true;
    }
    double plantingChance = attackChance;
    if (botPolicies[id]) {
      const float logit =
          botPolicies[id]->evaluate(botObservation(id, px, py, 0), context.data())[1];
      plantingChance = 1 / (1 + std::exp(-std::clamp(double(logit), -8., 8.)));
    }
    if (!threatened && target && time >= p.nextBombAt && random() < plantingChance) {
      // Temporarily include our proposed bomb in route planning. Never arm it
      // unless there is a reachable refuge outside every predicted blast.
      bombs.push_back({-1, id, px, py, p.range, time + Fuse});
      int escape = route(true);
      bombs.pop_back();
      if (escape >= 0 && place(id)) {
        chosen = escape;
        p.nextBombAt = time + (level == 0 ? 1.2 : level == 1 ? .7 : .35);
      }
    }
    if (chosen >= 0) {
      p.botPreviousCell = origin;
      p.botTargetX = px + dx[chosen];
      p.botTargetY = py + dy[chosen];
      move(id, dx[chosen], dy[chosen]);
    }
  }
}
} // namespace skirmish
