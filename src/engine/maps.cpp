#include "arena.hpp"
#include "geometry.hpp"
#include <algorithm>
#include <cmath>
#include <set>
#include <vector>
// Map-specific mechanisms. The shared rules call these from Arena::step.
namespace skirmish {
// Wildgrove: a mirrored temple maze. Quadrant rows are the top-left corner
// (x 0-7, y 0-6); the other three corners mirror it across both axes.
//   # wall   . floor   , room (random crate)   ^ spike trap   p pressure plate
//   T timed door   P plate door (opened by its nearest plate)
//   v sensor door opened from its north side   < sensor door opened from its east side
// Space keeps the layout's generic cell (the void around the Small island).
static const char *const TempleBig[] = {"########", "#..,,,T,", "#.###v#.", "#pP,.^#.",
                                        "#.#^###T", "#,.,###.", "#.#T.<.."};
static const char *const TempleSmall[] = {"        ", "        ", "  ######", "  #.P^T,",
                                          "  #p###T", "  #,###.", "  #.^<.."};
static const char *const TempleOpen[] = {"########", "#..,,,T,", "#.#,#v#.", "#pP,.^..",
                                         "#.#^###T", "#,.,###.", "#.#T.<.."};
constexpr double DoorWarning = 1.5, PlateHold = 4, SensorReach = .75, FloodStep = 1.6;
constexpr double SpikeCycle = 5, SpikeRise = 3.2, SpikeRaise = 4.2;

void Arena::buildTemple() {
  const auto &quadrant = layout == Layout::Big     ? TempleBig
                         : layout == Layout::Small ? TempleSmall
                                                   : TempleOpen;
  const double crates = layout == Layout::Open ? .3 : .5;
  const auto symbol = [&](int x, int y) {
    return quadrant[std::min(y, Height - 1 - y)][std::min(x, Width - 1 - x)];
  };
  const auto spawn = [&](int x, int y) {
    for (const auto &p : players)
      if (std::abs(p.x - x) + std::abs(p.y - y) <= 1)
        return true;
    return false;
  };
  std::vector<int> plateCells;
  for (int y = 0; y < Height; ++y)
    for (int x = 0; x < Width; ++x) {
      const int sx = std::min(x, Width - 1 - x), sy = std::min(y, Height - 1 - y);
      const char c = symbol(x, y);
      if (c == ' ')
        continue;
      if (sx != x || sy != y) {
        if (c != 'T' && c != 'P' && c != 'v' && c != '<')
          grid[y][x] = grid[sy][sx]; // Mirror crates rolled in the top-left quadrant.
      } else
        grid[y][x] = c == '#'                                        ? Solid
                     : c == ',' && !spawn(x, y) && random() < crates ? Fragile
                                                                     : Floor;
      const int mx = x <= Width / 2 ? 1 : -1, my = y <= Height / 2 ? 1 : -1;
      if (c == 'p')
        plateCells.push_back(cell(x, y));
      if (c == '^')
        spikes.push_back({cell(x, y), double((sx * 7 + sy * 3) % 5)});
      if (c == 'T')
        doors.push_back({cell(x, y), DoorKind::Timed, -1, false, 4 + random() * 5});
      if (c == 'P')
        doors.push_back({cell(x, y), DoorKind::Plate});
      if (c == 'v')
        doors.push_back({cell(x, y), DoorKind::Sensor, cell(x, y - my)});
      if (c == '<')
        doors.push_back({cell(x, y), DoorKind::Sensor, cell(x + mx, y)});
    }
  for (auto &door : doors) {
    grid[door.cell / Width][door.cell % Width] = Solid; // Every door starts closed.
    if (door.kind == DoorKind::Sensor)
      grid[door.trigger / Width][door.trigger % Width] = Floor; // Never blocked by a crate.
    if (door.kind != DoorKind::Plate)
      continue;
    const auto distance = [&](int c) {
      return std::abs(c % Width - door.cell % Width) + std::abs(c / Width - door.cell / Width);
    };
    door.trigger = *std::min_element(plateCells.begin(), plateCells.end(),
                                     [&](int a, int b) { return distance(a) < distance(b); });
  }
}

SpikeState Arena::spikeState(const SpikeTrap &trap) const {
  const double phase = std::fmod(time + trap.offset, SpikeCycle);
  return phase >= SpikeRaise  ? SpikeState::Raised
         : phase >= SpikeRise ? SpikeState::Rising
                              : SpikeState::Down;
}
bool Arena::spikesRaised(int c) const {
  return std::any_of(spikes.begin(), spikes.end(), [&](const SpikeTrap &trap) {
    return trap.cell == c && tile(c % Width, c / Width) == Floor &&
           spikeState(trap) == SpikeState::Raised;
  });
}

// Doors stay open while anything stands in the doorway.
void Arena::updateDoors() {
  const auto near = [&](int c, double reach) {
    return std::any_of(players.begin(), players.end(), [&](const Player &p) {
      return p.alive && std::hypot(p.x - c % Width, p.y - c / Width) < reach;
    });
  };
  for (auto &door : doors) {
    const int c = door.cell, x = c % Width, y = c / Width;
    if (tile(x, y) == Void || tile(x, y) == Hazard)
      continue;
    switch (door.kind) {
    case DoorKind::Timed:
      if (time >= door.toggleAt) {
        door.open = !door.open;
        door.toggleAt = time + 4 + random() * 5;
      }
      break;
    case DoorKind::Plate:
      if (near(door.trigger, .5))
        door.openUntil = time + PlateHold;
      door.open = time < door.openUntil;
      break;
    case DoorKind::Sensor:
      door.open = near(door.trigger, SensorReach);
      break;
    }
    bool occupied = fire.count(c) || near(c, .5 + Radius);
    for (const auto &b : bombs)
      occupied |= cell(b.x, b.y) == c;
    const Tile desired = door.open || occupied ? Floor : Solid;
    if (grid[y][x] != desired) {
      grid[y][x] = desired;
      ++terrainRevision;
    }
  }
}

// Open floor next to the poison water floods at the next step.
bool Arena::floodFront(int x, int y) const {
  if (theme != Theme::Jungle || tile(x, y) != Floor || time < HazardStart - warningDuration())
    return false;
  if (nextFloodAt <= HazardStart) // The first wave fills the temple itself.
    return insideTemple(x, y);
  for (int d = 0; d < 4; ++d)
    if (tile(x + dx[d], y + dy[d]) == Hazard)
      return true;
  return false;
}
void Arena::spreadFlood() {
  if (time + 1e-9 < nextFloodAt)
    return;
  std::vector<int> flooding;
  for (int y = 0; y < Height; ++y)
    for (int x = 0; x < Width; ++x)
      if (floodFront(x, y))
        flooding.push_back(cell(x, y));
  nextFloodAt += FloodStep;
  for (int c : flooding)
    submerge(c);
  if (!flooding.empty())
    ++terrainRevision;
}
// A tile lost to the final hazard: lava or space below, or water and snow over it.
void Arena::submerge(int c) {
  grid[c / Width][c % Width] = theme == Theme::Volcano || theme == Theme::Lab ? Void : Hazard;
  conveyors[c] = 0;
  if (theme == Theme::Lab || theme == Theme::Jungle) {
    bombs.erase(std::remove_if(bombs.begin(), bombs.end(),
                               [&](const Bomb &b) { return cell(b.x, b.y) == c; }),
                bombs.end());
    fire.erase(c);
    fireDamage.erase(c);
    fireOwners.erase(c);
    fireSources.erase(c);
  }
  pickups.erase(
      std::remove_if(pickups.begin(), pickups.end(), [&](auto p) { return cell(p.x, p.y) == c; }),
      pickups.end());
}

bool Arena::holdIce(Player &p, bool driven, double dt) {
  p.momentum = 0;
  if (driven)
    p.breakIce += dt;
  else
    p.breakIce = std::max(0., p.breakIce - dt * 1.5);
  if (p.breakIce < 1.2)
    return true;
  p.frozen = false;
  p.stillFor = 0;
  p.breakIce = 0;

  return false;
}

void Arena::carryOnConveyor(Player &p, double dt) {
  const int row = tileCoordinate(p.y), c = cell(tileCoordinate(p.x), row);
  int d = conveyors[c];
  if (c == playerPortalExit[p.id])
    for (const auto &pair : portals)
      if (c == pair[0] || c == pair[1])
        d = c == pair[0] ? 1 : 3;
  // Capture a released vertical arrival onto the lane before carrying it.
  if (d && std::abs(p.y - row) <= .2 && canOccupy(p.id, p.x, row)) {
    if (std::abs(p.y - row) > 1e-8) {
      p.y = row;
      p.momentum = 0;
      p.travelY = 0;
    }
    if (canOccupy(p.id, p.x + dx[d] * dt / .65, p.y))
      p.x += dx[d] * dt / .65;
  }
}

void Arena::updateFreezing(Player &p, double startX, double startY, double dt) {
  if (std::hypot(p.x - startX, p.y - startY) >= .001)
    p.stillFor = 0;
  else
    p.stillFor += dt;
  if (p.stillFor >= 5) {
    p.frozen = true;
    p.breakIce = 0;
    p.momentum = 0;
  }
}

void Arena::transportLab(double dt) {
  for (auto &p : players)
    if (p.alive) {
      const int c = cell(tileCoordinate(p.x), tileCoordinate(p.y));
      if (c != playerPortalExit[p.id])
        playerPortalExit[p.id] = -1;
      const int target = portalDestination(c);
      const int d = conveyors[c];
      const bool intake =
          target >= 0 && (d == 1 ? c % Width > target % Width : c % Width < target % Width);
      if (target >= 0 && (intake || p.inputX || p.inputY) && c != playerPortalExit[p.id] &&
          canOccupy(p.id, target % Width, target / Width)) {
        p.x = target % Width;
        p.y = target / Width;
        p.previousX = p.x;
        p.previousY = p.y;
        playerPortalExit[p.id] = target;
        p.momentum = 0;
      }
    }
  for (auto &b : bombs) {
    const int c = cell(b.x, b.y);
    if (c != b.portalExit)
      b.portalExit = -1;
    const int target = portalDestination(c);
    const bool blocked =
        std::any_of(bombs.begin(), bombs.end(),
                    [&](const Bomb &other) {
                      return other.id != b.id && cell(other.x, other.y) == target;
                    }) ||
        std::any_of(players.begin(), players.end(), [&](const Player &p) {
          return p.alive && target >= 0 && overlapsTile(p.x, p.y, target % Width, target / Width);
        });
    const int d = conveyors[c];
    const bool intake = target >= 0 && (d == 1 ? b.x > target % Width : b.x < target % Width);
    if (intake && c != b.portalExit && !blocked) {
      b.x = target % Width;
      b.y = target / Width;
      b.portalExit = target;
      for (const auto &p : players)
        b.passable[p.id] = false;
    }
  }

  if (time + dt + 1e-9 < nextConveyorAt)
    return;
  nextConveyorAt += .65;
  // Resolve a whole belt step together so an occupied destination that is
  // vacated in this step does not stall a train of flasks or a full loop.
  std::vector<int> targets(bombs.size(), -1);
  for (std::size_t i = 0; i < bombs.size(); ++i) {
    const auto &bomb = bombs[i];
    const int origin = cell(bomb.x, bomb.y), d = conveyors[origin];
    if (!d)
      continue;
    const int paired = portalDestination(origin);
    int target = cell(bomb.x + dx[d], bomb.y + dy[d]);
    if (paired >= 0 && (d == 1 ? bomb.x > paired % Width : bomb.x < paired % Width))
      target = paired;
    if (tile(target % Width, target / Width) != Floor)
      continue;
    bool blocked = false;
    for (const auto &p : players)
      if (p.alive && std::abs(p.y - target / Width) < .05 &&
          conveyors[cell(tileCoordinate(p.x), tileCoordinate(p.y))] &&
          overlapsTile(p.x, p.y, target % Width, target / Width) &&
          !overlapsTile(p.x, p.y, bomb.x, bomb.y)) {
        const double pushedX = target % Width + dx[d] * (.5 + Radius + 1e-7);
        if (!canOccupy(p.id, pushedX, p.y))
          blocked = true;
      }
    if (!blocked)
      targets[i] = target;
  }
  bool changed;
  do {
    changed = false;
    for (std::size_t i = 0; i < bombs.size(); ++i)
      if (targets[i] >= 0)
        for (std::size_t j = 0; j < bombs.size(); ++j)
          if (i != j && ((cell(bombs[j].x, bombs[j].y) == targets[i] && targets[j] < 0) ||
                         (targets[j] == targets[i] && bombs[j].id < bombs[i].id))) {
            targets[i] = -1;
            changed = true;
            break;
          }
  } while (changed);
  for (std::size_t i = 0; i < bombs.size(); ++i)
    if (targets[i] >= 0) {
      auto &bomb = bombs[i];
      const int old = cell(bomb.x, bomb.y);
      const int direction = conveyors[old];
      for (auto &p : players)
        if (p.alive && std::abs(p.y - targets[i] / Width) < .05 &&
            conveyors[cell(tileCoordinate(p.x), tileCoordinate(p.y))] &&
            overlapsTile(p.x, p.y, targets[i] % Width, targets[i] / Width) &&
            !overlapsTile(p.x, p.y, bomb.x, bomb.y)) {
          p.x = targets[i] % Width + dx[direction] * (.5 + Radius + 1e-7);
          p.previousX = p.x;
          p.momentum = 0;
        }
      bomb.x = targets[i] % Width;
      bomb.y = targets[i] / Width;
      bomb.portalExit = portalDestination(old) == targets[i] ? targets[i] : -1;
      // Only the original placement overlap permits walking off a bomb.
      for (const auto &p : players)
        bomb.passable[p.id] =
            bomb.passable[p.id] && p.alive && overlapsTile(p.x, p.y, bomb.x, bomb.y);
    }
}

void Arena::collapseCrackedIce() {
  for (int c = 0; c < Width * Height; ++c)
    if (iceHits[c] >= 4 && grid[c / Width][c % Width] == Floor) {
      grid[c / Width][c % Width] = Void;
      pickups.erase(std::remove_if(pickups.begin(), pickups.end(),
                                   [&](auto p) { return cell(p.x, p.y) == c; }),
                    pickups.end());
      ++terrainRevision;
    }
}

void Arena::consumeHazards() {
  bool terrainChanged = false;
  while (consumed < int(hazardCells.size()) && hazardCells[consumed].at <= time + 1e-9) {
    const int c = hazardCells[consumed++].cell;
    if (tile(c % Width, c / Width) == Void || tile(c % Width, c / Width) == Hazard)
      continue;
    submerge(c);
    terrainChanged = true;
  }
  if (terrainChanged)
    ++terrainRevision;
}

bool Arena::resolveGemTrial() {
  if (gemCell < 0) {
    // The gem appears on an open outer site as the flood begins.
    const int inset = layout == Layout::Small ? 2 : 0;
    std::vector<int> sites;
    for (int c : {cell(1 + inset, Height / 2), cell(Width - 2 - inset, Height / 2),
                  cell(Width / 2, 1 + inset), cell(Width / 2, Height - 2 - inset)})
      if (tile(c % Width, c / Width) == Floor)
        sites.push_back(c);
    if (sites.empty())
      return false;
    gemCell = sites[rng() % sites.size()];
  }
  if (gemCell >= 0 && tile(gemCell % Width, gemCell / Width) == Floor) {
    std::set<int> collectors;
    int winner = -1;
    for (const auto &p : players)
      if (p.alive && std::hypot(p.x - gemCell % Width, p.y - gemCell / Width) <= .4) {
        collectors.insert(teams[p.id]);
        winner = p.id;
      }
    if (!collectors.empty()) {
      finish(collectors.size() == 1 ? winner : -1);
      return true;
    }
  }

  return false;
}
} // namespace skirmish
