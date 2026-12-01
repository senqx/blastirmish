#include "arena.hpp"
#include "geometry.hpp"
#include <algorithm>
#include <bitset>
#include <cmath>
#include <iomanip>
#include <limits>
#include <locale>
#include <set>
#include <sstream>
#include <tuple>
namespace skirmish {
// Round setup, map layouts and final-hazard schedules.
// Each player starts in their own corner of the layout.
void Arena::spawn(Player &p) {
  const int inset = this->inset();
  const int left = 1 + inset, right = Width - 2 - inset;
  const int top = 1 + inset, bottom = Height - 2 - inset;
  p.x = p.previousX = p.id == 0 || p.id == 3 ? left : right;
  p.y = p.previousY = p.id < 2 ? top : bottom;
  p.anchorX = p.x;
  p.anchorY = p.y;
}
// Budget actual tiles, not quadrant samples: a mirror group can cover 1, 2 or 4.
void Arena::placeCrates() {
  std::bitset<Width * Height> reserved;
  for (const auto &door : doors)
    reserved.set(door.trigger);
  for (const auto &spike : spikes)
    reserved.set(spike.cell);
  using Group = std::vector<int>;
  std::vector<Group> groups;
  int eligible = 0;
  for (int y = 0; y <= Height / 2; ++y)
    for (int x = 0; x <= Width / 2; ++x) {
      if (grid[y][x] != Floor || conveyors[cell(x, y)] || reserved[cell(x, y)])
        continue;
      const int home = inset() + 1;
      if (std::abs(x - home) + std::abs(y - home) <= 1 || (y == home && x == home + 2))
        continue;
      if (theme == Theme::Jungle && x >= Width / 2 - 2 && y >= Height / 2 - 1)
        continue;
      Group group{cell(x, y)};
      if (2 * x != Width - 1)
        group.push_back(cell(Width - 1 - x, y));
      if (2 * y != Height - 1) {
        const auto count = group.size();
        for (size_t i = 0; i < count; ++i)
          group.push_back(cell(group[i] % Width, Height - 1 - y));
      }
      eligible += int(group.size());
      groups.push_back(std::move(group));
    }
  if (!eligible)
    return;
  std::shuffle(groups.begin(), groups.end(), rng);
  // Compute the tile counts that symmetry allows, then sample from the upper
  // part of that range more often. This runs once at round setup.
  using Counts = std::bitset<Width * Height + 1>;
  std::vector<Counts> possible(groups.size() + 1);
  possible[0].set(0);
  for (size_t i = 0; i < groups.size(); ++i)
    possible[i + 1] = possible[i] | (possible[i] << groups[i].size());
  std::vector<int> budgets;
  for (int n = (eligible + 1) / 2; n <= eligible * 4 / 5; ++n)
    if (possible.back()[n])
      budgets.push_back(n);
  // A future tiny custom layout may have just one indivisible group.
  int budget = eligible;
  if (!budgets.empty()) {
    std::uniform_int_distribution<size_t> pick(0, budgets.size() - 1);
    const auto first = pick(rng), second = pick(rng);
    budget = budgets[std::max(first, second)];
  }
  for (size_t i = groups.size(); i-- > 0 && budget > 0;) {
    const int size = int(groups[i].size());
    if (budget < size || !possible[i][budget - size] || (possible[i][budget] && random() < .5))
      continue;
    for (int c : groups[i])
      grid[c / Width][c % Width] = Fragile;
    budget -= size;
  }
}
void Arena::resetRound() {
  ++round;
  ++terrainRevision;
  time = 0;
  ended = false;
  result = {};
  confirmId = -1;
  bombs.clear();
  worms.clear();
  fire.clear();
  fireOwners.clear();
  fireDamage.clear();
  fireSources.clear();
  pickups.clear();
  nextId = 1;
  consumed = 0;
  hazardCells.clear();
  iceHits.fill(0);
  gemCell = -1;
  conveyors.fill(0);
  portals.clear();
  playerPortalExit.fill(-1);
  doors.clear();
  spikes.clear();
  nextFloodAt = HazardStart;
  nextConveyorAt = .65;
  const int inset = this->inset();
  const int left = 1 + inset, right = Width - 2 - inset;
  const int top = 1 + inset, bottom = Height - 2 - inset;
  for (int i = 0; i < 4; ++i) {
    players[i] = {};
    players[i].id = i;
    players[i].alive = participating[i];
    players[i].nextThink = .3 + i * .13;
    spawn(players[i]);
  }
  for (int y = 0; y < Height; ++y)
    for (int x = 0; x < Width; ++x) {
      grid[y][x] = x < left || y < top || x > right || y > bottom ? Void
                   : (x - inset) % 2 == 0 && (y - inset) % 2 == 0 ? Solid
                                                                  : Floor;
      if (grid[y][x] != Void)
        hazardCells.push_back({cell(x, y), 0});
    }
  // Only Volcano starts with an open drop; other arenas have a solid rim.
  // The final hazard also consumes this rim so it cannot shelter a survivor forever.
  if (theme != Theme::Volcano)
    for (int y = top - 1; y <= bottom + 1; ++y)
      for (int x = left - 1; x <= right + 1; ++x)
        if (x == left - 1 || x == right + 1 || y == top - 1 || y == bottom + 1) {
          grid[y][x] = Solid;
          hazardCells.push_back({cell(x, y), 0});
        }
  if (theme == Theme::Jungle)
    buildTemple();
  if (theme == Theme::Lab) {
    for (int y = Height / 2 - 1; y <= Height / 2 + 1; ++y)
      for (int x = Width / 2 - 1; x <= Width / 2 + 1; ++x)
        grid[y][x] = Solid; // Glass containment chamber occupies three by three tiles.
    const int beltInset = layout == Layout::Small ? 1 : 2;
    for (int y : {top + beltInset, bottom - beltInset}) {
      portals.push_back({cell(left - 1, y), cell(right + 1, y)});
      for (int x = left - 1; x <= right + 1; ++x) {
        grid[y][x] = Floor;
        conveyors[cell(x, y)] = y < Height / 2 ? 1 : 3;
      }
    }
  }
  placeCrates();
  avalancheDirection = int(rng() % 4);
  // Prefer exposed edges while retaining occasional interior fractures.
  // Precompute the weighted order once; simulation ticks only consume it.
  std::vector<int> remaining, order;
  std::array<bool, Width * Height> collapsed{};
  for (int y = 0; y < Height; ++y)
    for (int x = 0; x < Width; ++x)
      collapsed[cell(x, y)] = tile(x, y) == Void;
  for (const auto &h : hazardCells)
    remaining.push_back(h.cell);
  auto weight = [&](int c) {
    int exposed = 0;
    for (int d = 0; d < 4; ++d) {
      const int x = c % Width + dx[d], y = c / Width + dy[d];
      exposed += x < 0 || y < 0 || x >= Width || y >= Height || collapsed[cell(x, y)];
    }
    return 1 + 8 * exposed * exposed;
  };
  while (!remaining.empty()) {
    unsigned total = 0;
    for (int c : remaining)
      total += weight(c);
    unsigned choice = rng() % total;
    std::size_t index = 0;
    while (choice >= unsigned(weight(remaining[index]))) {
      choice -= weight(remaining[index]);
      ++index;
    }
    const int c = remaining[index];
    order.push_back(c);
    collapsed[c] = true;
    remaining[index] = remaining.back();
    remaining.pop_back();
  }
  // Classic: walls drop in a spiral, ring by ring, from a random corner inward.
  std::array<int, Width * Height> spiral;
  spiral.fill(-1);
  if (theme == Theme::Classic) {
    const int corner = int(rng() % 4);
    auto place = [&, index = 0](int x, int y) mutable {
      if (corner & 1)
        x = Width - 1 - x;
      if (corner & 2)
        y = Height - 1 - y;
      spiral[cell(x, y)] = index++;
    };
    for (int x0 = left, x1 = right, y0 = top, y1 = bottom; x0 <= x1 && y0 <= y1;
         ++x0, --x1, ++y0, --y1) {
      for (int x = x0; x <= x1; ++x)
        place(x, y0);
      for (int y = y0 + 1; y <= y1; ++y)
        place(x1, y);
      for (int x = x1 - 1; y1 > y0 && x >= x0; --x)
        place(x, y1);
      for (int y = y1 - 1; x1 > x0 && y > y0; --y)
        place(x0, y);
    }
    order.erase(std::remove_if(order.begin(), order.end(), [&](int c) { return spiral[c] < 0; }),
                order.end()); // The solid rim is already a wall.
  }
  // Dunes: the giant worm eats the arena in random chunks of about seven
  // tiles, grown around random seeds; each chunk goes in one bite.
  std::array<int, Width * Height> chunk;
  chunk.fill(0);
  int chunks = 1;
  if (theme == Theme::Desert) {
    std::vector<int> seeds(order);
    std::shuffle(seeds.begin(), seeds.end(), rng);
    seeds.resize(std::max<std::size_t>(6, order.size() / 7));
    chunks = int(seeds.size());
    for (int c : order) {
      int nearest = 0, best = 1 << 20;
      for (int i = 0; i < chunks; ++i) {
        const int distance =
            4 * (std::abs(seeds[i] % Width - c % Width) + std::abs(seeds[i] / Width - c / Width)) +
            int((c * 7 + i * 13) % 3); // Jitter keeps borders ragged.
        if (distance < best) {
          best = distance;
          nearest = i;
        }
      }
      chunk[c] = nearest;
    }
  }
  // Distinct, deterministic fronts preserve opposing spawn fairness.
  if (theme != Theme::Volcano) {
    // Lab: the black hole sweeps round as it pulls, starting from a random
    // direction, so tiles at equal distance (such as opposite corners) fall
    // seconds apart instead of together.
    const double sweep = random();
    auto priority = [&](int c) {
      const int x = c % Width - Width / 2, y = c / Width - Height / 2;
      if (theme == Theme::Classic)
        return double(spiral[c]);
      if (theme == Theme::Desert)
        return double(chunk[c]);
      if (theme == Theme::Jungle)
        return double(std::abs(x) + std::abs(y));
      if (theme == Theme::Ice)
        return double(x * dx[avalancheDirection] +
                      y * dy[avalancheDirection]); // Avalanche enters from the opposite edge.
      const double turn = std::atan2(double(y), double(x)) / (2 * M_PI) + .5 + sweep;
      return x * x + y * y + 24 * (turn - std::floor(turn)); // Nearest tiles first.
    };
    std::stable_sort(order.begin(), order.end(),
                     [&](int a, int b) { return priority(a) < priority(b); });
  }
  hazardCells.clear();
  std::array<double, Width> snowOffset{};
  if (theme == Theme::Ice)
    for (auto &offset : snowOffset)
      offset = (random() - .5) * 1.6;
  const auto snowPosition = [&](int c) {
    return double((c % Width) * dx[avalancheDirection] + (c / Width) * dy[avalancheDirection]) +
           snowOffset[dx[avalancheDirection] ? c / Width : c % Width];
  };
  double snowFirst = 1e9, snowLast = -1e9;
  if (theme == Theme::Ice)
    for (int c : order) {
      snowFirst = std::min(snowFirst, snowPosition(c));
      snowLast = std::max(snowLast, snowPosition(c));
    }
  // Tiles fall in groups spaced more than the one-second draw window apart, so
  // the last two survivors are rarely caught together (Classic drops single
  // walls in a spiral, which already separates them).
  const int batch = theme == Theme::Classic ? 1 : 5;
  const int batches = (int(order.size()) + batch - 1) / batch;
  for (std::size_t i = 0; i < order.size(); ++i) {
    double phase = batches > 1 ? double(int(i) / batch) / (batches - 1) : 1;
    if (theme == Theme::Ice)
      phase = (snowPosition(order[i]) - snowFirst) / (snowLast - snowFirst);
    if (theme == Theme::Desert)
      phase = double(chunk[order[i]]) / std::max(1, chunks - 1);
    // The temple flood spreads on its own; this schedule only guarantees that
    // walls and sealed rooms are also submerged by the round limit.
    const double start = theme == Theme::Ice      ? HazardStart
                         : theme == Theme::Jungle ? HazardStart + 25
                                                  : HazardStart + warningDuration();
    const bool core = theme == Theme::Lab && std::abs(order[i] % Width - Width / 2) <= 1 &&
                      std::abs(order[i] / Width - Height / 2) <= 1;
    hazardCells.push_back({order[i], core ? HazardStart : start + (RoundLimit - start) * phase});
  }
  std::stable_sort(hazardCells.begin(), hazardCells.end(),
                   [](const HazardCell &a, const HazardCell &b) { return a.at < b.at; });
}

double Arena::warningDuration() const {
  return 2.;
}
} // namespace skirmish
