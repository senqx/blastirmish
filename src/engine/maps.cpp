#include "arena.hpp"
#include "geometry.hpp"
#include <algorithm>
#include <cmath>
#include <set>
#include <vector>
// Map-specific mechanisms. The shared rules call these from Arena::step.
namespace skirmish {
void Arena::updateJungleGates() {
  for (const auto &p : players)
    if (p.alive && std::find(plates.begin(), plates.end(),
                             cell(tileCoordinate(p.x), tileCoordinate(p.y))) != plates.end())
      gatesOpenUntil = time + 3;
  for (int c : gates) {
    if (tile(c % Width, c / Width) == Void || tile(c % Width, c / Width) == Hazard)
      continue;
    bool occupied = fire.count(c);
    for (const auto &p : players)
      occupied |= p.alive && overlapsTile(p.x, p.y, c % Width, c / Width);
    for (const auto &b : bombs)
      occupied |= cell(b.x, b.y) == c;
    if (time >= gateAt[c]) {
      gateOpen[c] = !gateOpen[c];
      gateAt[c] = time + 4 + random() * 5;
    }
    const Tile desired = gateOpen[c] || time < gatesOpenUntil || occupied ? Floor : Solid;
    if (grid[c / Width][c % Width] != desired) {
      grid[c / Width][c % Width] = desired;
      ++terrainRevision;
    }
  }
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

void Arena::moveSwarms(double dt) {
  for (std::size_t i = 0; i < swarms.size(); ++i) {
    auto &s = swarms[i];
    const Player *target = nullptr;
    double nearest = 1e9;
    // Flying hunters ignore walls, while terrain and gates stay intact.
    for (int k = 0; k < 4; ++k) {
      const auto &p = players[(k + int(i)) % 4];
      if (!p.alive)
        continue;
      double d = std::hypot(p.x - s.x, p.y - s.y);
      if (d < nearest) {
        nearest = d;
        target = &p;
      }
    }
    if (target && nearest > 0) {
      const double travel = std::min(nearest, (1.25 + .8 * (time - HazardStart) / 60) * dt);
      s.x += (target->x - s.x) * travel / nearest;
      s.y += (target->y - s.y) * travel / nearest;
    }
  }
}

void Arena::consumeHazards() {
  bool terrainChanged = false;
  while (consumed < int(hazardCells.size()) && hazardCells[consumed].at <= time + 1e-9) {
    const int c = hazardCells[consumed++].cell;
    if (theme == Theme::Jungle)
      continue;
    grid[c / Width][c % Width] = (theme == Theme::Voncano || theme == Theme::Lab) ? Void : Hazard;
    terrainChanged = true;
    if (theme == Theme::Lab) {
      conveyors[c] = 0;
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
  if (terrainChanged)
    ++terrainRevision;
}

bool Arena::resolveGemTrial() {
  if (gemCell < 0 && consumed < 2) {
    const int inset = layout == Layout::Small ? 2 : 0;
    const int choices[] = {cell(2 + inset, Height / 2), cell(Width - 3 - inset, Height / 2),
                           cell(Width / 2, 2 + inset), cell(Width / 2, Height - 3 - inset)};
    gemCell = choices[rng() % 4];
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
