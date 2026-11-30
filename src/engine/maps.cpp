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
//   # wall   . floor   , room (random crate)   ^ spike trap
// One-way gates are placed each round on two random corridor tiles of the
// quadrant (mirrored), and open from a random side while someone stands there.
// Space keeps the layout's generic cell (the void around the island).
// The temple has four open entrances, and every spawn keeps a route to it that
// needs no gate (crates can be blasted).
static const char *const TempleBig[] = {"        ", " #######", " #..,...", " #.#,#..",
                                        " #..,##.", " #.,.##.", " #.#^..."};
static const char *const TempleSmall[] = {"        ", "        ", "  ######", "  #..,..",
                                          "  #..,#.", "  #.,##.", "  #^...."};
// The flood front advances unevenly: each step, every front tile floods with
// FloodChance, so the last dry tiles are lost one at a time, not together.
constexpr double DoorReach = .75, FloodStep = 2.5, FloodChance = .5;
constexpr double SpikeCycle = 5, SpikeRise = 3.2, SpikeRaise = 4.2;

// Gate spots: quadrant corridor tiles open along one axis and walled on at
// least one side across it, off the mirror axes and away from the spawn.
void Arena::placeGates(const char *const *quadrant) {
  const int cx = Width / 2, cy = Height / 2, home = 1 + inset();
  const auto open = [&](int x, int y) {
    return quadrant[std::min(y, Height - 1 - y)][std::min(x, Width - 1 - x)] != '#' &&
           quadrant[std::min(y, Height - 1 - y)][std::min(x, Width - 1 - x)] != ' ';
  };
  struct Spot {
    int x, y;
    bool across;
  };
  std::vector<Spot> spots;
  for (int y = 0; y < cy; ++y)
    for (int x = 0; x < cx; ++x) {
      const char c = quadrant[y][x];
      if ((c != '.' && c != ',') || std::abs(x - home) + std::abs(y - home) <= 1)
        continue;
      const bool up = open(x, y - 1), down = open(x, y + 1), left = open(x - 1, y),
                 right = open(x + 1, y);
      if (left && right && !(up && down))
        spots.push_back({x, y, true});
      else if (up && down && !(left && right))
        spots.push_back({x, y, false});
    }
  // Mirrored copies of a quadrant spot.
  const auto copies = [&](const Spot &s) {
    return std::array<int, 4>{cell(s.x, s.y), cell(Width - 1 - s.x, s.y),
                              cell(s.x, Height - 1 - s.y), cell(Width - 1 - s.x, Height - 1 - s.y)};
  };
  // The spawn must reach the temple without passing a gate (crates can burn).
  const auto reachable = [&](const std::vector<Spot> &chosen) {
    std::array<bool, Width * Height> blocked{}, seen{};
    for (const auto &s : chosen)
      for (int c : copies(s))
        blocked[c] = true;
    std::vector<int> queue{cell(home, home)};
    seen[queue[0]] = true;
    for (std::size_t i = 0; i < queue.size(); ++i) {
      const int c = queue[i];
      if (c == cell(cx, cy))
        return true;
      for (int d = 0; d < 4; ++d) {
        const int x = c % Width + dx[d], y = c / Width + dy[d], n = cell(x, y);
        if (tile(x, y) == Solid || tile(x, y) == Void || blocked[n] || seen[n])
          continue;
        seen[n] = true;
        queue.push_back(n);
      }
    }
    return false;
  };
  std::vector<Spot> chosen;
  for (int attempt = 0; attempt < 40 && chosen.size() < 2 && !spots.empty(); ++attempt) {
    const Spot s = spots[rng() % spots.size()];
    const bool clash = std::any_of(chosen.begin(), chosen.end(), [&](const Spot &o) {
      return std::abs(o.x - s.x) + std::abs(o.y - s.y) <= 1;
    });
    auto trial = chosen;
    trial.push_back(s);
    if (!clash && reachable(trial))
      chosen = trial;
  }
  for (const auto &s : chosen) {
    const int side = random() < .5 ? -1 : 1; // the side it opens from, mirrored
    for (int c : copies(s)) {
      const int x = c % Width, y = c / Width;
      const int ox = s.across ? (x == s.x ? side : -side) : 0,
                oy = s.across ? 0 : (y == s.y ? side : -side);
      grid[y][x] = Floor;
      doors.push_back({c, cell(x + ox, y + oy)});
    }
  }
}

void Arena::buildTemple() {
  const auto &quadrant = layout == Layout::Big ? TempleBig : TempleSmall;
  const double crates = .4;
  const auto spawn = [&](int x, int y) {
    for (const auto &p : players)
      if (std::abs(p.x - x) + std::abs(p.y - y) <= 1)
        return true;
    return false;
  };
  for (int y = 0; y < Height; ++y)
    for (int x = 0; x < Width; ++x) {
      const int sx = std::min(x, Width - 1 - x), sy = std::min(y, Height - 1 - y);
      const char c = quadrant[sy][sx];
      if (c == ' ')
        continue;
      if (sx != x || sy != y)
        grid[y][x] = grid[sy][sx]; // Mirror the top-left quadrant, crates included.
      else
        grid[y][x] = c == '#'                                        ? Solid
                     : c == ',' && !spawn(x, y) && random() < crates ? Fragile
                                                                     : Floor;
      if (c == '^')
        spikes.push_back({cell(x, y), double((sx * 7 + sy * 3) % 5)});
    }
  placeGates(quadrant);
  for (const auto &door : doors) {
    grid[door.cell / Width][door.cell % Width] = Solid;       // Gates start closed.
    grid[door.trigger / Width][door.trigger % Width] = Floor; // Never blocked by a crate.
  }
}

SpikeState Arena::spikeState(const SpikeTrap &trap) const {
  const double phase = std::fmod(time + trap.offset, SpikeCycle);
  return phase >= SpikeRaise  ? SpikeState::Raised
         : phase >= SpikeRise ? SpikeState::Rising
                              : SpikeState::Down;
}
std::array<double, 2> Arena::spikeWindow(const SpikeTrap &trap) const {
  const double phase = std::fmod(time + trap.offset, SpikeCycle);
  const double raise = SpikeRaise - phase; // Negative while already raised.
  return {raise, raise + SpikeCycle - SpikeRaise};
}
bool Arena::spikesRaised(int c) const {
  return std::any_of(spikes.begin(), spikes.end(), [&](const SpikeTrap &trap) {
    return trap.cell == c && tile(c % Width, c / Width) == Floor &&
           spikeState(trap) == SpikeState::Raised;
  });
}

// A one-way door is open while someone is next to it on the trigger side, and
// it never closes on a player, bomb or flame in the doorway.
void Arena::updateDoors() {
  const auto near = [&](int c, double reach) {
    return std::any_of(players.begin(), players.end(), [&](const Player &p) {
      return p.alive && std::hypot(p.x - c % Width, p.y - c / Width) < reach;
    });
  };
  for (const auto &door : doors) {
    const int c = door.cell, x = c % Width, y = c / Width;
    if (tile(x, y) == Void || tile(x, y) == Hazard)
      continue;
    bool open = near(door.trigger, DoorReach) || near(c, .5 + Radius) || fire.count(c);
    for (const auto &b : bombs)
      open |= cell(b.x, b.y) == c;
    const Tile desired = open ? Floor : Solid;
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
      if (floodFront(x, y) && (nextFloodAt <= HazardStart || random() < FloodChance))
        flooding.push_back(cell(x, y));
  nextFloodAt += FloodStep;
  for (int c : flooding)
    submerge(c);
  if (!flooding.empty())
    ++terrainRevision;
}
// A tile lost to the final hazard: lava, space or sand below; water or snow over
// it; or, in Classic, a wall dropped onto it.
void Arena::submerge(int c) {
  grid[c / Width][c % Width] = theme == Theme::Classic                         ? Solid
                               : theme == Theme::Jungle || theme == Theme::Ice ? Hazard
                                                                               : Void;
  conveyors[c] = 0;
  if (theme != Theme::Volcano && theme != Theme::Ice) {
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
      // Pushing outward on a portal always goes through, even right after exiting it.
      const bool outward =
          target >= 0 && p.inputX && (p.inputX < 0) == (c % Width < target % Width);
      if (target >= 0 &&
          (outward || ((intake || p.inputX || p.inputY) && c != playerPortalExit[p.id])) &&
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
  const std::vector<int> targets = beltTargets();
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

// Resolve a whole belt step together so an occupied destination that is
// vacated in this step does not stall a train of flasks or a full loop.
std::vector<int> Arena::beltTargets() const {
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
  return targets;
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

// The worm's head crosses one tile per WormStep and its surfaced body takes
// whoever stands under it. Jars on its path burst; pillars and pits are passed
// underground.
int Arena::wormKiller(int c) const {
  for (const auto &w : worms)
    for (int i = 0; i < 3; ++i)
      if (w.cells[i] == c && tile(c % Width, c / Width) == Floor && time >= w.window(i)[0] &&
          time < w.window(i)[1])
        return w.instigator;
  return -2;
}
void Arena::moveWorms() {
  for (const auto &w : worms)
    for (int i = 0; i < 3; ++i) {
      const int c = w.cells[i];
      if (c < 0 || time < w.at + i * WormStep || time >= w.at + (i + 1) * WormStep ||
          tile(c % Width, c / Width) != Fragile)
        continue;
      grid[c / Width][c % Width] = Floor;
      ++terrainRevision;
      if (w.instigator >= 0 && w.instigator < 4)
        ++players[w.instigator].cratesDestroyed;
      if (random() < .3)
        pickups.push_back(
            {c % Width, c / Width, static_cast<Power>(std::min(2, int(random() * 3)))});
    }
  worms.erase(std::remove_if(worms.begin(), worms.end(),
                             [&](const Worm &w) { return time >= w.window(2)[1]; }),
              worms.end());
}

bool Arena::resolveGemTrial() {
  if (gemCell < 0) {
    // The gem appears on an open outer site as the flood begins.
    const int inset = this->inset();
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

namespace skirmish {
bool Arena::configureSandbox(int themeId) {
  if (!configureMatch(themeId, 3, 2, -1))
    return false;
  sandbox = true;
  gemTrial = false;
  return setBot(1, false);
}
bool Arena::setTile(int x, int y, Tile t) {
  if (!sandbox || x < 0 || y < 0 || x >= Width || y >= Height || t == Hazard)
    return false;
  const int c = cell(x, y);
  grid[y][x] = t;
  iceHits[c] = 0;
  if (t != Floor) {
    bombs.erase(std::remove_if(bombs.begin(), bombs.end(),
                               [&](const Bomb &b) { return cell(b.x, b.y) == c; }),
                bombs.end());
    pickups.erase(std::remove_if(pickups.begin(), pickups.end(),
                                 [&](const Pickup &p) { return cell(p.x, p.y) == c; }),
                  pickups.end());
  }
  ++terrainRevision;
  return true;
}
// Upgrade levels: speed 1-5 (6.25 to 10), blast range 1-5 (2 to 6 tiles),
// bombs 1-3, the same limits as power-ups.
bool Arena::adjustPower(int id, Power kind, int delta) {
  if (!sandbox || id < 0 || id >= 4)
    return false;
  auto &p = players[id];
  if (kind == Speed) {
    const int level = std::clamp(int(std::ceil(p.speed - 6.25 - 1e-9)) + 1 + delta, 1, 5);
    p.speed = std::min(10.0, 6.25 + level - 1);
  } else if (kind == Range)
    p.range = std::clamp(p.range + delta, 2, 6);
  else
    p.capacity = std::clamp(p.capacity + delta, 1, 3);
  return true;
}
bool Arena::setBot(int id, bool present) {
  if (!sandbox || id < 1 || id >= 4)
    return false;
  participating[id] = botControlled[id] = present;
  auto &p = players[id];
  p = {};
  p.id = id;
  p.alive = present;
  p.nextThink = time + .3;
  spawn(p);
  return true;
}
// Move the round clock; every pending timer moves with it, so bombs, fire and
// worms keep their remaining time.
void Arena::jumpTo(double target) {
  if (!sandbox)
    return;
  target = std::clamp(target, 0., RoundLimit);
  const double delta = target - time;
  for (auto &b : bombs)
    b.at += delta;
  for (auto &[c, end] : fire)
    end += delta;
  for (auto &[c, causes] : fireDamage)
    for (auto &cause : causes) {
      cause.ignitedAt += delta;
      cause.expires += delta;
    }
  for (auto &w : worms) {
    w.born += delta;
    w.at += delta;
  }
  for (auto &p : players) {
    p.nextThink += delta;
    p.nextBombAt += delta;
    p.blastShieldUntil += delta;
    if (p.eliminatedAt >= 0)
      p.eliminatedAt += delta;
  }
  nextConveyorAt += delta;
  nextFloodAt = std::max(HazardStart, nextFloodAt + delta);
  time = target;
  if (delta < 0) { // Going back re-arms hazards that are still ahead.
    consumed = 0;
    while (consumed < int(hazardCells.size()) && hazardCells[consumed].at <= time)
      ++consumed;
  }
}
} // namespace skirmish
