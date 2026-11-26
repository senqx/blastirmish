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
// Round setup, map layouts and final-hazard schedules.
void Arena::resetRound() {
  ++round;
  ++terrainRevision;
  time = 0;
  ended = false;
  result = {};
  confirmId = -1;
  bombs.clear();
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
  gateAt.fill(0);
  gateOpen.fill(false);
  for (auto &s : swarms)
    s = {double(Width / 2), double(Height / 2)};
  conveyors.fill(0);
  portals.clear();
  playerPortalExit.fill(-1);
  plates.clear();
  gates.clear();
  gatesOpenUntil = 0;
  nextConveyorAt = .65;
  const int inset = layout == Layout::Small ? 2 : 0;
  const int left = 1 + inset, right = Width - 2 - inset;
  const int top = 1 + inset, bottom = Height - 2 - inset;
  const int xs[] = {left, right, right, left}, ys[] = {top, top, bottom, bottom};
  for (int i = 0; i < 4; ++i) {
    players[i] = {};
    players[i].id = i;
    players[i].alive = participating[i];
    players[i].x = players[i].previousX = xs[i];
    players[i].y = players[i].previousY = ys[i];
    players[i].nextThink = .3 + i * .13;
  }
  for (int y = 0; y < Height; ++y)
    for (int x = 0; x < Width; ++x) {
      bool protect = false;
      for (auto p : players)
        if (std::abs(p.x - x) + std::abs(p.y - y) <= 1)
          protect = true;
      // Generate one quadrant and mirror it across both arena axes.
      // All map types, including randomized crates, share this rule.
      const int sx = std::min(x, Width - 1 - x);
      const int sy = std::min(y, Height - 1 - y);
      if (sx != x || sy != y) {
        grid[y][x] = grid[sy][sx];
      } else {
        grid[y][x] = x < left || y < top || x > right || y > bottom ? Void
                     : (layout == Layout::Big     ? sx % 2 == 0 && sy % 2 == 0
                        : layout == Layout::Small ? (sx - inset) % 2 == 0 && (sy - inset) % 2 == 0
                                                  : sx % 4 == 0 && sy % 2 == 0)
                         ? Solid
                         : (!protect && random() < (layout == Layout::Big     ? .58
                                                    : layout == Layout::Small ? .5
                                                                              : .30)
                                ? Fragile
                                : Floor);
      }
      if (grid[y][x] != Void)
        hazardCells.push_back({cell(x, y), 0});
    }
  // Only Voncano starts with an open drop; other arenas have a solid rim.
  // The final hazard also consumes this rim so it cannot shelter a survivor forever.
  if (theme != Theme::Voncano)
    for (int y = top - 1; y <= bottom + 1; ++y)
      for (int x = left - 1; x <= right + 1; ++x)
        if (x == left - 1 || x == right + 1 || y == top - 1 || y == bottom + 1) {
          grid[y][x] = Solid;
          hazardCells.push_back({cell(x, y), 0});
        }
  if (theme == Theme::Jungle) {
    // Mirrored stone corridors with timed doorways.
    for (int y = top; y <= bottom; ++y)
      for (int x = left; x <= right; ++x) {
        const int sx = std::min(x, Width - 1 - x), sy = std::min(y, Height - 1 - y);
        const unsigned pattern = (sx * 17 + sy * 31) % 11;
        if (grid[y][x] == Solid && pattern % 3 != 0)
          grid[y][x] = Floor;
        if (grid[y][x] == Fragile && pattern < 5)
          grid[y][x] = Floor;
        if (y == top + 2 || y == bottom - 2)
          grid[y][x] = (x == left || x == right) ? Floor : Solid;
        if ((x == left + 1 || x == right - 1) && y >= top + 1 && y <= bottom - 1 && y != Height / 2)
          grid[y][x] = Solid;
        // A five-by-three temple with four doorways and a walkable interior.
        if (std::abs(x - Width / 2) <= 2 && std::abs(y - Height / 2) <= 1) {
          const bool wall = std::abs(y - Height / 2) == 1 && x != Width / 2;
          grid[y][x] = wall ? Solid : Floor;
        }
      }
    for (int c : {cell(left + 1, Height / 2), cell(right - 1, Height / 2), cell(Width / 2, top + 1),
                  cell(Width / 2, bottom - 1)})
      grid[c / Width][c % Width] = Floor;
  }
  if (theme == Theme::Jungle) {
    plates = {cell(5, 4), cell(9, 4), cell(5, 8), cell(9, 8)};
    gates = {cell(5, 6),
             cell(9, 6),
             cell(left + 2, top + 2),
             cell(right - 2, top + 2),
             cell(left + 2, bottom - 2),
             cell(right - 2, bottom - 2),
             cell(Width / 2, top + 2),
             cell(Width / 2, bottom - 2),
             cell(left + 1, top + 1),
             cell(right - 1, top + 1),
             cell(left + 1, bottom - 1),
             cell(right - 1, bottom - 1)};
    for (int c : plates)
      grid[c / Width][c % Width] = Floor;
    for (int c : gates) {
      grid[c / Width][c % Width] = Solid;
      gateAt[c] = 4 + random() * 5;
    }
  }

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
  windDirection = int(rng() % 4);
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
  // Distinct, deterministic fronts preserve opposing spawn fairness.
  if (theme != Theme::Voncano) {
    auto priority = [&](int c) {
      const int x = c % Width - Width / 2, y = c / Width - Height / 2;
      if (theme == Theme::Jungle)
        return std::abs(x) + std::abs(y);
      if (theme == Theme::Ice)
        return x * dx[windDirection] +
               y * dy[windDirection]; // Avalanche enters from the upwind edge.
      return x * x + y * y;           // The central singularity consumes nearest tiles first.
    };
    std::stable_sort(order.begin(), order.end(),
                     [&](int a, int b) { return priority(a) < priority(b); });
  }
  hazardCells.clear();
  if (theme == Theme::Jungle)
    return;
  std::array<double, Width> snowOffset{};
  if (theme == Theme::Ice)
    for (auto &offset : snowOffset)
      offset = (random() - .5) * 1.6;
  const auto snowPosition = [&](int c) {
    return double((c % Width) * dx[windDirection] + (c / Width) * dy[windDirection]) +
           snowOffset[dx[windDirection] ? c / Width : c % Width];
  };
  double snowFirst = 1e9, snowLast = -1e9;
  if (theme == Theme::Ice)
    for (int c : order) {
      snowFirst = std::min(snowFirst, snowPosition(c));
      snowLast = std::max(snowLast, snowPosition(c));
    }
  const int batch = 3;
  const int batches = (int(order.size()) + batch - 1) / batch;
  for (std::size_t i = 0; i < order.size(); ++i) {
    double phase = batches > 1 ? double(int(i) / batch) / (batches - 1) : 1;
    if (theme == Theme::Ice) {
      phase = (snowPosition(order[i]) - snowFirst) / (snowLast - snowFirst);
    }
    const double start = theme == Theme::Ice ? HazardStart : HazardStart + warningDuration();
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
double Arena::swarmRadius() const {
  if (time < HazardStart)
    return 0;
  const double phase = std::clamp((time - HazardStart) / (RoundLimit - HazardStart), 0., 1.);
  return .45 + .7 * phase + 20 * std::pow(phase, 8);
}
double Arena::windStrength() const {
  if (theme != Theme::Ice || time < HazardStart)
    return 0.;
  const double phase = std::clamp((time - HazardStart) / (RoundLimit - HazardStart), 0., 1.);
  return (.4 + 3.5 * phase * phase) * (.92 + .08 * std::sin(time * 2.1));
}
} // namespace skirmish
