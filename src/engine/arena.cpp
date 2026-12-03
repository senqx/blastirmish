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
unsigned Arena::terrainEpoch() {
  static unsigned epoch = 0;
  return ++epoch << 20;
}
double Arena::random() {
  return std::generate_canonical<double, 32>(rng);
}
void Arena::dropPowerup(int c) {
  if (random() < (layout == Layout::Small ? .45 : .30))
    pickups.push_back({c % Width, c / Width, static_cast<Power>(std::min(2, int(random() * 3)))});
}
Tile Arena::tile(int x, int y) const {
  return x < 0 || y < 0 || x >= Width || y >= Height ? Solid : grid[y][x];
}
bool Arena::configureMatch(int themeId, int activeMask, int botMask, int teamMask) {
  if (themeId < 0 || themeId >= ThemeCount || activeMask < 0 || activeMask > 15 || botMask < 0 ||
      botMask > 15 || !(activeMask & ~botMask) || (botMask & ~activeMask) ||
      teamMask < -1 || teamMask > 15)
    return false;
  int count = 0;
  for (int i = 0; i < 4; ++i)
    count += bool(activeMask & (1 << i));
  if (count < 2)
    return false;
  if (teamMask >= 0) {
    int side = 0;
    for (int i = 0; i < 4; ++i)
      side += bool(teamMask & (1 << i));
    if (activeMask != 15 || side != 2)
      return false;
  }
  theme = static_cast<Theme>(themeId);
  teamMode = teamMask >= 0;
  for (int i = 0; i < 4; ++i) {
    participating[i] = activeMask & (1 << i);
    botControlled[i] = botMask & (1 << i);
    teams[i] = teamMode ? int(bool(teamMask & (1 << i))) : i;
  }
  coastDuration = theme == Theme::Ice ? .38 : .045;
  scores.fill(0);
  round = 0;
  resetRound();
  return true;
}

bool Arena::move(int id, double mx, double my) {
  if (id < 0 || id >= 4 || ended || !std::isfinite(mx) || !std::isfinite(my) || std::abs(mx) > 1 ||
      std::abs(my) > 1 || !players[id].alive)
    return false;
  const double length = mx && my ? std::max(1.0, std::hypot(mx, my)) : 1.0;
  players[id].inputX = mx / length;
  players[id].inputY = my / length;
  return true;
}
int Arena::portalDestination(int c) const {
  for (const auto &pair : portals) {
    const int target = pair[0] == c ? pair[1] : pair[1] == c ? pair[0] : -1;
    if (target >= 0 && tile(c % Width, c / Width) == Floor &&
        tile(target % Width, target / Width) == Floor)
      return target;
  }
  return -1;
}
// A known drop is a movement boundary on sand and volcanic rock. Ice has
// no such footing. Collapsing terrain still resolves under the player's feet.
static bool guardedEdge(Theme theme, Tile tile) {
  return tile == Void && (theme == Theme::Volcano || theme == Theme::Desert);
}
bool Arena::canOccupy(int id, double x, double y) const {
  if (guardedEdge(theme, tile(tileCoordinate(x), tileCoordinate(y))))
    return false;
  if (theme == Theme::Lab && (x < 0 || y < 0 || x > Width - 1 || y > Height - 1))
    return false;
  // Lab: past an edge portal there is only empty space; nobody walks into it.
  if (theme == Theme::Lab && !portals.empty()) {
    const int lo = portals[0][0] % Width, hi = portals[0][1] % Width;
    if (x < std::min(lo, hi) || x > std::max(lo, hi))
      return false;
  }
  for (int ty = tileCoordinate(y - Radius); ty <= tileCoordinate(y + Radius); ++ty)
    for (int tx = tileCoordinate(x - Radius); tx <= tileCoordinate(x + Radius); ++tx)
      if ((tile(tx, ty) == Solid || tile(tx, ty) == Fragile) && overlapsTile(x, y, tx, ty))
        return false;
  for (const auto &bomb : bombs)
    if (!bomb.passable[id] && overlapsTile(x, y, bomb.x, bomb.y))
      return false;
  return true;
}
bool Arena::place(int id) {
  if (id < 0 || id >= 4 || ended)
    return false;
  auto &p = players[id];
  const int x = tileCoordinate(p.x), y = tileCoordinate(p.y);
  if (!p.alive || p.frozen || tile(x, y) != Floor)
    return false;
  int active = 0;
  for (auto b : bombs) {
    if (b.x == x && b.y == y)
      return false;
    if (b.owner == id)
      ++active;
  }
  if (active >= p.capacity)
    return false;
  Bomb bomb{nextId++, id, x, y, p.range, time + Fuse};
  for (const auto &player : players)
    bomb.passable[player.id] = player.alive && overlapsTile(player.x, player.y, x, y);
  bombs.push_back(bomb);
  ++p.bombsPlaced;
  return true;
}
std::vector<int> Arena::blastCells(const Bomb &b) const {
  std::vector<int> cells;
  cells.reserve(1 + 4 * b.range);
  cells.push_back(cell(b.x, b.y));
  for (int d = 0; d < 4; ++d)
    for (int n = 1; n <= b.range; ++n) {
      int x = b.x + dx[d] * n, y = b.y + dy[d] * n;
      auto t = tile(x, y);
      if (t == Solid)
        break;
      cells.push_back(cell(x, y));
      if (t == Fragile)
        break;
    }
  return cells;
}
bool Arena::insideTemple(double x, double y) const {
  return theme == Theme::Jungle && std::abs(x - 7) < 1.5 && std::abs(y - 6) < 1.5;
}
// The temple hides what happens inside from players outside it; anyone
// inside sees the whole interior (including fire from their own bombs).
bool Arena::observed(int observer, double x, double y) const {
  return observer < 0 || !insideTemple(x, y) ||
         insideTemple(players[observer].x, players[observer].y);
}
void Arena::disconnectPlayer(int id) {
  if (id < 0 || id >= 4)
    return;
  sitOutRound(id);
  participating[id] = false;
}
void Arena::sitOutRound(int id) {
  if (id < 0 || id >= 4 || !participating[id] || !players[id].alive)
    return;
  auto &p = players[id];
  p.alive = false;
  p.deathX = tileCoordinate(p.x);
  p.deathY = tileCoordinate(p.y);
  p.eliminatedAt = time;
}
void Arena::tick(double dt, bool enableBots, const std::function<void()> &onHazardStart) {
  if (ended || !std::isfinite(dt) || dt <= 0)
    return;
  // Small integration steps prevent movement tunnelling, including with a large
  // dt.
  double remaining = std::min(dt, RoundLimit - time);
  while (remaining > 1e-10 && !ended) {
    const double slice = std::min(remaining, SimulationStep);
    for (auto &p : players) {
      p.previousX = p.x;
      p.previousY = p.y;
    }
    const double before = time;
    step(slice, enableBots);
    if (onHazardStart && before < HazardStart && time >= HazardStart)
      onHazardStart();
    remaining -= slice;
  }
}
void Arena::step(double dt, bool enableBots) {
  if (enableBots)
    bots();
  if (theme == Theme::Jungle)
    updateDoors();
  for (auto &p : players) {
    if (!p.alive)
      continue;
    const bool driven = p.inputX || p.inputY;
    if (theme == Theme::Ice && p.frozen && holdIce(p, driven, dt))
      continue;
    double inputX = p.inputX, inputY = p.inputY;
    double remaining = p.speed * dt;
    if (driven) {
      p.momentum = p.speed;
    } else {
      const double deceleration = 6.25 / std::max(coastDuration, 1e-6);
      const double coastStep = std::min(dt, p.momentum / deceleration);
      remaining = p.momentum * coastStep - .5 * deceleration * coastStep * coastStep;
      p.momentum = std::max(0., p.momentum - deceleration * dt);
      inputX = p.travelX;
      inputY = p.travelY;
    }
    const double startX = p.x, startY = p.y;
    if (enableBots && botControlled[p.id] && p.botTargetX >= 0)
      remaining = std::min(remaining, std::hypot(p.botTargetX - p.x, p.botTargetY - p.y));
    while (remaining > 1e-10 && (inputX || inputY)) {
      double vx = 0, vy = 0, limit = remaining;
      const double cx = std::round(p.x), cy = std::round(p.y);
      auto open = [&](int x, int y) {
        const Tile next = tile(x, y);
        if (guardedEdge(theme, next) || (next != Floor && next != Void && next != Hazard))
          return false;
        for (const auto &bomb : bombs)
          if (bomb.x == x && bomb.y == y && !bomb.passable[p.id])
            return false;
        return true;
      };
      // A perpendicular request aligns to a usable junction instead of
      // requiring exact key timing: the nearest one, or else the other
      // neighbour if it is close (any distance on a belt, which keeps riders
      // between centres).
      const auto junction = [&](double along, double centre, bool vertical, int side) {
        const auto usable = [&](int lane) {
          return vertical ? open(lane, int(cy) + side) : open(int(cx) + side, lane);
        };
        if (usable(int(centre)))
          return centre;
        const int other = int(centre) + (along > centre ? 1 : -1);
        const bool belt = theme == Theme::Lab && conveyors[cell(int(cx), int(cy))];
        return usable(other) && (belt || std::abs(other - along) < .65) ? double(other) : NAN;
      };
      if (std::abs(p.x - cx) > 1e-8) {
        const double lane =
            !inputX && inputY ? junction(p.x, cx, true, inputY > 0 ? 1 : -1) : double(NAN);
        const bool turn = !std::isnan(lane);
        vx = turn ? (lane > p.x ? 1 : -1) : inputX ? (inputX > 0 ? 1 : -1) : p.travelX;
        if (!vx)
          break;
        const double center = turn ? lane : vx > 0 ? std::ceil(p.x) : std::floor(p.x);
        limit = std::min(limit, std::abs(center - p.x));
      } else if (std::abs(p.y - cy) > 1e-8) {
        const double lane =
            !inputY && inputX ? junction(p.y, cy, false, inputX > 0 ? 1 : -1) : double(NAN);
        const bool turn = !std::isnan(lane);
        vy = turn ? (lane > p.y ? 1 : -1) : inputY ? (inputY > 0 ? 1 : -1) : p.travelY;
        if (!vy)
          break;
        const double center = turn ? lane : vy > 0 ? std::ceil(p.y) : std::floor(p.y);
        limit = std::min(limit, std::abs(center - p.y));
      } else {
        const int ix = inputX > 0 ? 1 : inputX < 0 ? -1 : 0;
        const int iy = inputY > 0 ? 1 : inputY < 0 ? -1 : 0;
        const bool horizontal = ix && open(int(cx) + ix, int(cy));
        const bool vertical = iy && open(int(cx), int(cy) + iy);
        if (vertical && (!horizontal || p.travelX))
          vy = iy;
        else if (horizontal)
          vx = ix;
        else
          break;
        limit = std::min(limit, 1.0);
      }
      if (!canOccupy(p.id, p.x + vx * limit, p.y + vy * limit))
        break;
      p.x += vx * limit;
      p.y += vy * limit;
      p.travelX = vx;
      p.travelY = vy;
      remaining -= limit;
      if (std::abs(p.x - std::round(p.x)) < 1e-8)
        p.x = std::round(p.x);
      if (std::abs(p.y - std::round(p.y)) < 1e-8)
        p.y = std::round(p.y);
    }
    if (p.x == startX && p.y == startY)
      p.momentum = 0;
    if (theme == Theme::Lab && !p.inputY)
      carryOnConveyor(p, dt);
    if (theme == Theme::Ice)
      updateFreezing(p, startX, startY, dt);
    // Idling is staying around one spot: moving more than a tile and a half
    // away from it starts a new spot.
    if (std::hypot(p.x - p.anchorX, p.y - p.anchorY) > 1.5) {
      p.anchorX = p.x;
      p.anchorY = p.y;
      p.idleFor = 0;
    } else
      p.idleFor += dt;
    if (p.idleFor > IdleLimit && time < HazardStart)
      p.idleOverLimit += dt;
  }
  if (theme == Theme::Lab)
    transportLab(dt);
  for (auto &bomb : bombs)
    for (const auto &p : players)
      if (bomb.passable[p.id] && !overlapsTile(p.x, p.y, bomb.x, bomb.y))
        bomb.passable[p.id] = false;
  // Players are now at their final coordinates for this step. Only these four
  // tiles are needed to distinguish walking into a hole from a new collapse.
  std::array<Tile, 4> terrainBefore;
  for (const auto &p : players)
    terrainBefore[p.id] = tile(tileCoordinate(p.x), tileCoordinate(p.y));
  time += dt;
  if (std::abs(time - RoundLimit) < 1e-8)
    time = RoundLimit;
  for (auto it = fire.begin(); it != fire.end();)
    if (it->second <= time) {
      fireOwners.erase(it->first);
      fireSources.erase(it->first);
      it = fire.erase(it);
    } else
      ++it;
  auto earlier = [](const FireDamage &a, const FireDamage &b) {
    return std::tie(a.ignitedAt, a.rootBomb, a.bombId) <
           std::tie(b.ignitedAt, b.rootBomb, b.bombId);
  };
  for (auto it = fireDamage.begin(); it != fireDamage.end();) {
    auto &causes = it->second;
    const auto before = causes.size();
    causes.erase(std::remove_if(causes.begin(), causes.end(),
                                [&](const auto &cause) { return cause.expires <= time; }),
                 causes.end());
    if (causes.empty())
      it = fireDamage.erase(it);
    else {
      if (causes.size() != before) {
        const auto &primary = *std::min_element(causes.begin(), causes.end(), earlier);
        fireOwners[it->first] = primary.instigator;
        fireSources[it->first] = {primary.x, primary.y};
      }
      ++it;
    }
  }
  struct Detonation {
    Bomb bomb;
    int instigator, root;
  };
  std::vector<Detonation> due;
  std::set<int> scheduled, exploded;
  std::map<int, FireDamage> broken;
  // Expired fuses are independent roots, including genuinely simultaneous ones.
  for (const auto &b : bombs)
    if (b.at <= time + 1e-9) {
      due.push_back({b, b.movedBy >= 0 && b.movedBy < 4 ? b.movedBy : b.owner, b.id});
      scheduled.insert(b.id);
    }
  std::sort(due.begin(), due.end(), [](const auto &a, const auto &b) {
    return std::tie(a.bomb.at, a.bomb.id) < std::tie(b.bomb.at, b.bomb.id);
  });
  for (const auto &b : bombs)
    if (!scheduled.count(b.id) && fire.count(cell(b.x, b.y))) {
      int instigator = b.movedBy >= 0 && b.movedBy < 4 ? b.movedBy : b.owner, root = b.id;
      const auto causes = fireDamage.find(cell(b.x, b.y));
      if (causes != fireDamage.end()) {
        const auto &cause =
            *std::min_element(causes->second.begin(), causes->second.end(), earlier);
        instigator = cause.instigator;
        root = cause.rootBomb;
      }
      due.push_back({b, instigator, root});
      scheduled.insert(b.id);
    }
  for (std::size_t i = 0; i < due.size(); ++i) {
    const auto detonation = due[i];
    const auto &b = detonation.bomb;
    if (!exploded.insert(b.id).second)
      continue;
    FireDamage cause{b.id, b.owner, detonation.instigator, detonation.root, b.x,
                     b.y,  time,    time + FireDuration};
    if (theme == Theme::Desert && random() < WormChance) {
      const int d = std::min(3, int(random() * 4));
      // Tiles from the arena edge it tunnels in from to the first tile it crosses.
      const int x0 = b.x - dx[d], y0 = b.y - dy[d];
      const int tunnel = dx[d] > 0   ? x0 + 1
                         : dx[d] < 0 ? Width - x0
                         : dy[d] > 0 ? y0 + 1
                                     : Height - y0;
      Worm worm{
          {}, d, detonation.instigator, time, time + std::max(WormDelay, tunnel * WormApproach)};
      for (int i = 0; i < 3; ++i) {
        const int x = b.x + dx[d] * (i - 1), y = b.y + dy[d] * (i - 1);
        worm.cells[i] = x < 0 || y < 0 || x >= Width || y >= Height ? -1 : cell(x, y);
      }
      worms.push_back(worm);
    }
    for (int c : blastCells(b)) {
      // Count distinct fire exposures, not every tick or overlapping chain blast.
      const Tile surface = tile(c % Width, c / Width);
      const bool insulated = std::any_of(players.begin(), players.end(), [&](const auto &p) {
        return p.alive && p.frozen && cell(tileCoordinate(p.x), tileCoordinate(p.y)) == c;
      });
      if (theme == Theme::Ice && !insulated && (surface == Floor || surface == Fragile) &&
          !fire.count(c)) {
        if (iceHits[c] < 4) {
          ++iceHits[c];
          ++terrainRevision;
        }
      }
      fire[c] = std::max(fire[c], cause.expires);
      fireDamage[c].push_back(cause);
      const auto &primary = *std::min_element(fireDamage[c].begin(), fireDamage[c].end(), earlier);
      fireOwners[c] = primary.instigator;
      fireSources[c] = {primary.x, primary.y};
      if (tile(c % Width, c / Width) == Fragile) {
        const auto previous = broken.find(c);
        if (previous == broken.end() || earlier(cause, previous->second))
          broken.insert_or_assign(c, cause);
      }
      pickups.erase(std::remove_if(pickups.begin(), pickups.end(),
                                   [c](auto p) { return cell(p.x, p.y) == c; }),
                    pickups.end());
      for (const auto &other : bombs)
        if (cell(other.x, other.y) == c && !scheduled.count(other.id)) {
          due.push_back({other, detonation.instigator, detonation.root});
          scheduled.insert(other.id);
        }
    }
  }
  if (!broken.empty())
    ++terrainRevision;
  for (const auto &[c, cause] : broken) {
    grid[c / Width][c % Width] = Floor;
    if (cause.instigator >= 0 && cause.instigator < 4)
      ++players[cause.instigator].cratesDestroyed;
    dropPowerup(c);
  }
  if (theme == Theme::Ice && !exploded.empty())
    collapseCrackedIce();
  if (theme == Theme::Desert)
    moveWorms();
  bombs.erase(
      std::remove_if(bombs.begin(), bombs.end(), [&](auto b) { return exploded.count(b.id); }),
      bombs.end());
  if (theme == Theme::Jungle)
    spreadFlood();
  consumeHazards();
  for (auto &p : players) {
    // Center occupancy, rather than body overlap, decides a fall.
    // At exactly half a tile, favor any safe neighboring floor.
    const int centerX = tileCoordinate(p.x), centerY = tileCoordinate(p.y);
    auto unsafe = [&](int x, int y) { return tile(x, y) == Void || tile(x, y) == Hazard; };
    bool lethal = unsafe(centerX, centerY);
    int killer = -1, blastX = -1, blastY = -1;
    if (lethal && std::abs(p.x - (std::floor(p.x) + .5)) < 1e-9)
      lethal = unsafe(int(std::floor(p.x)), centerY) && unsafe(int(std::ceil(p.x)), centerY);
    if (lethal && std::abs(p.y - (std::floor(p.y) + .5)) < 1e-9)
      lethal = unsafe(centerX, int(std::floor(p.y))) && unsafe(centerX, int(std::ceil(p.y)));
    const bool fell = lethal;
    // Raised temple spikes impale anyone standing over their tile.
    if (theme == Theme::Jungle && spikesRaised(cell(centerX, centerY)))
      lethal = true;
    // Dunes: a passing sandworm swallows whoever stands on its tile.
    const int swallower = theme == Theme::Desert ? wormKiller(cell(centerX, centerY)) : -2;
    if (swallower > -2)
      lethal = true;
    // Classic: a wall that drops onto a player's tile crushes them.
    if (theme == Theme::Classic && tile(centerX, centerY) == Solid)
      lethal = true;
    bool hasCause = false;
    FireDamage lethalCause{};
    if (fell && tile(centerX, centerY) == Void && theme == Theme::Ice &&
        iceHits[cell(centerX, centerY)] >= 4) {
      auto causes = fireDamage.find(cell(centerX, centerY));
      if (causes != fireDamage.end())
        for (const auto &cause : causes->second)
          if (!hasCause || earlier(cause, lethalCause)) {
            lethalCause = cause;
            hasCause = true;
          }
    }
    if (theme == Theme::Ice && p.frozen && !fell) {
      bool struck = false;
      for (int y = tileCoordinate(p.y - Radius); y <= tileCoordinate(p.y + Radius); ++y)
        for (int x = tileCoordinate(p.x - Radius); x <= tileCoordinate(p.x + Radius); ++x)
          struck |= fire.count(cell(x, y)) && overlapsTile(p.x, p.y, x, y);
      if (struck) {
        p.frozen = false;
        p.stillFor = 0;
        p.breakIce = 0;
        p.blastShieldUntil = time + FireDuration;
      }
    }
    if (!fell && time >= p.blastShieldUntil)
      for (int y = tileCoordinate(p.y - Radius); y <= tileCoordinate(p.y + Radius); ++y)
        for (int x = tileCoordinate(p.x - Radius); x <= tileCoordinate(p.x + Radius); ++x)
          if (fire.count(cell(x, y)) && overlapsTile(p.x, p.y, x, y)) {
            lethal = true;
            const auto causes = fireDamage.find(cell(x, y));
            if (causes != fireDamage.end())
              for (const auto &cause : causes->second)
                if (!hasCause || earlier(cause, lethalCause)) {
                  lethalCause = cause;
                  hasCause = true;
                }
          }
    if (hasCause) {
      killer = lethalCause.instigator;
      blastX = lethalCause.x;
      blastY = lethalCause.y;
    } else if (swallower > -2)
      killer = swallower;
    if (p.alive && lethal && !(sandbox && invincible[p.id])) {
      p.alive = false;
      p.eliminatedAt = time;
      p.eliminatedBy = killer;
      p.lethalBombOwner = hasCause ? lethalCause.owner : -1;
      p.lethalBombId = hasCause ? lethalCause.bombId : -1;
      const Tile under = terrainBefore[p.id];
      p.selfEliminated =
          (fell && !hasCause && (under == Void || under == Hazard)) || killer == p.id;
      p.blastX = blastX;
      p.blastY = blastY;
      if (killer >= 0 && killer < 4 && killer != p.id && teams[killer] != teams[p.id])
        ++players[killer].eliminations;
      p.deathX = tileCoordinate(p.x);
      p.deathY = tileCoordinate(p.y);
      p.inputX = p.inputY = 0;
    }
    if (!p.alive)
      continue;
    for (auto it = pickups.begin(); it != pickups.end();) {
      if (!fire.count(cell(it->x, it->y)) && std::hypot(it->x - p.x, it->y - p.y) <= .4) {
        const double previousSpeed = p.speed;
        const int previousRange = p.range, previousCapacity = p.capacity;
        switch (it->kind) {
        case Speed:
          p.speed = std::min(10.0, p.speed + 1.0);
          break;
        case Range:
          p.range = std::min(6, p.range + 1);
          break;
        case Capacity:
          p.capacity = std::min(3, p.capacity + 1);
          break;
        }
        if (p.speed > previousSpeed || p.range > previousRange || p.capacity > previousCapacity)
          ++p.upgradesCollected;
        it = pickups.erase(it);
      } else
        ++it;
    }
  }
  if (theme == Theme::Jungle && gemTrial && time >= HazardStart && resolveGemTrial())
    return;
  if (sandbox) { // No winner: the eliminated return to their corner.
    for (auto &p : players)
      if (participating[p.id] && !p.alive && time >= p.eliminatedAt + SandboxRespawn) {
        const Player old = p;
        p = {};
        p.id = old.id;
        p.alive = true;
        p.speed = old.speed;
        p.range = old.range;
        p.capacity = old.capacity;
        p.nextThink = time;
        spawn(p);
      }
    return;
  }
  unsigned livingSides = 0;
  int survivor = -1;
  for (const auto &p : players)
    if (p.alive) {
      livingSides |= 1u << teams[p.id];
      if (survivor < 0)
        survivor = p.id;
    }
  if (!livingSides) {
    finish(-1);
    return;
  }
  if ((livingSides & (livingSides - 1)) == 0) {
    if (confirmId < 0) {
      confirmId = survivor;
      confirmAt = time;
    }
    if (time + 1e-9 >= confirmAt + Confirmation || time >= RoundLimit)
      finish(survivor);
  }
}
void Arena::finish(int winner) {
  if (ended || winner < -1 || winner >= 4)
    return;
  ended = true;
  if (winner >= 0)
    for (int i = 0; i < 4; ++i)
      if (participating[i] && teams[i] == teams[winner])
        ++scores[i];
  bool over = round >= 7;
  int max = 0, leader = -1, count = 0;
  std::set<int> checked;
  for (int i = 0; i < 4; ++i) {
    if (!participating[i] || !checked.insert(teams[i]).second)
      continue;
    over = over || scores[i] >= 3;
    if (scores[i] > max) {
      max = scores[i];
      leader = i;
      count = 1;
    } else if (scores[i] == max) {
      leader = i;
      ++count;
    }
  }
  result = {winner, over, over && count == 1 ? leader : -1};
}
} // namespace skirmish
