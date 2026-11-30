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
// Snapshot serialization shared by WebAssembly and LAN clients.
std::string Arena::json() const {
  std::ostringstream o;
  o.imbue(std::locale::classic());
  o << std::setprecision(12);
  auto boolstr = [](bool b) { return b ? "true" : "false"; };
  o << "{\"rules\":{\"fuse\":" << Fuse << ",\"hazardStart\":" << HazardStart
    << ",\"step\":" << SimulationStep << ",\"roundLimit\":" << RoundLimit
    << ",\"wormStep\":" << WormStep << "},\"skill\":" << botSkill[1]
    << ",\"sandbox\":" << boolstr(sandbox) << ",\"terrainRevision\":" << terrainRevision
    << ",\"round\":" << round << ",\"time\":" << time << ",\"scores\":[";
  for (int i = 0; i < 4; ++i) {
    if (i)
      o << ',';
    o << scores[i];
  }
  o << "],\"grid\":[";
  const char *tiles[] = {"floor", "solid", "fragile", "void", "hazard"};
  for (int y = 0; y < Height; ++y) {
    if (y)
      o << ',';
    o << '[';
    for (int x = 0; x < Width; ++x) {
      if (x)
        o << ',';
      o << '"' << tiles[grid[y][x]] << '"';
    }
    o << ']';
  }
  const char *layouts[] = {"big", "small"};
  const char *themes[] = {"volcano", "jungle", "ice", "lab", "classic", "desert"};
  o << "],\"arena\":\"" << themes[int(theme)] << "\",\"teamMode\":" << boolstr(teamMode)
    << ",\"layout\":\"" << layouts[int(layout)] << "\",\"warnings\":[";
  bool warningFirst = true;
  for (std::size_t i = consumed; i < hazardCells.size(); ++i) {
    const auto &h = hazardCells[i];
    if (h.at - warningDuration() > time)
      break;
    if (tile(h.cell % Width, h.cell / Width) == Void ||
        tile(h.cell % Width, h.cell / Width) == Hazard)
      continue;
    if (!warningFirst)
      o << ',';
    warningFirst = false;
    o << '[' << h.cell << ',' << h.at << ']';
  }
  for (int y = 0; y < Height; ++y)
    for (int x = 0; x < Width; ++x)
      if (floodFront(x, y)) {
        if (!warningFirst)
          o << ',';
        warningFirst = false;
        o << '[' << cell(x, y) << ',' << nextFloodAt << ']';
      }
  o << "],\"portals\":[";
  for (std::size_t i = 0; i < portals.size(); ++i) {
    if (i)
      o << ',';
    o << '[' << portals[i][0] << ',' << portals[i][1] << ']';
  }
  o << "],\"gemTrial\":" << boolstr(gemTrial) << ",\"gemCell\":" << gemCell << ",\"avalanche\":["
    << dx[avalancheDirection] << ',' << dy[avalancheDirection] << "],\"iceDamage\":[";
  bool firstIce = true;
  for (int c = 0; c < Width * Height; ++c)
    if (iceHits[c]) {
      if (!firstIce)
        o << ',';
      firstIce = false;
      o << '[' << c << ',' << int(iceHits[c]) << ']';
    }
  o << "],\"players\":[";

  for (int i = 0; i < 4; ++i) {
    auto p = players[i];
    if (i)
      o << ',';
    o << "{\"id\":" << p.id << ",\"x\":" << p.x << ",\"y\":" << p.y
      << ",\"frozen\":" << boolstr(p.frozen) << ",\"stillFor\":" << p.stillFor
      << ",\"breakIce\":" << p.breakIce << ",\"active\":" << boolstr(participating[i])
      << ",\"team\":" << teams[i] << ",\"alive\":" << boolstr(p.alive) << ",\"range\":" << p.range
      << ",\"capacity\":" << p.capacity << ",\"speed\":" << p.speed
      << ",\"previousX\":" << p.previousX << ",\"previousY\":" << p.previousY
      << ",\"eliminatedBy\":" << p.eliminatedBy << ",\"lethalBombOwner\":" << p.lethalBombOwner
      << ",\"lethalBombId\":" << p.lethalBombId
      << ",\"selfEliminated\":" << boolstr(p.selfEliminated)
      << ",\"invincible\":" << boolstr(invincible[i]) << ",\"eliminations\":" << p.eliminations
      << ",\"bombsPlaced\":" << p.bombsPlaced << ",\"cratesDestroyed\":" << p.cratesDestroyed
      << ",\"upgradesCollected\":" << p.upgradesCollected << ",\"blastX\":" << p.blastX
      << ",\"blastY\":" << p.blastY << ",\"deathX\":" << p.deathX << ",\"deathY\":" << p.deathY
      << '}';
  }
  // Lab belts move flasks a whole tile per step; beltTo and beltPhase let the
  // view draw them gliding with the belt instead of trailing behind it.
  const auto belt = theme == Theme::Lab ? beltTargets() : std::vector<int>(bombs.size(), -1);
  o << "],\"beltPhase\":" << std::clamp(1 - (nextConveyorAt - time) / .65, 0., 1.);
  o << ",\"bombs\":[";
  for (std::size_t i = 0; i < bombs.size(); ++i) {
    auto b = bombs[i];
    if (i)
      o << ',';
    o << "{\"id\":" << b.id << ",\"owner\":" << b.owner << ",\"x\":" << b.x << ",\"y\":" << b.y
      << ",\"at\":" << b.at << ",\"beltTo\":" << belt[i] << '}';
  }
  o << "],\"worms\":[";
  for (std::size_t i = 0; i < worms.size(); ++i) {
    const auto &w = worms[i];
    o << (i ? "," : "") << "{\"cells\":[" << w.cells[0] << ',' << w.cells[1] << ',' << w.cells[2]
      << "],\"direction\":" << w.direction << ",\"born\":" << w.born << ",\"at\":" << w.at << '}';
  }
  o << "],\"pickups\":[";
  for (std::size_t i = 0; i < pickups.size(); ++i) {
    auto p = pickups[i];
    if (i)
      o << ',';
    o << "{\"x\":" << p.x << ",\"y\":" << p.y << ",\"kind\":" << int(p.kind) << '}';
  }
  o << "],\"fire\":[";
  bool first = true;
  for (auto [c, t] : fire) {
    if (!first)
      o << ',';
    first = false;
    o << '[' << c << ',' << t << ']';
  }
  o << "],\"conveyors\":[";
  bool beltFirst = true;
  for (int c = 0; c < Width * Height; ++c)
    if (conveyors[c] && tile(c % Width, c / Width) == Floor) {
      if (!beltFirst)
        o << ',';
      beltFirst = false;
      o << '[' << c << ',' << conveyors[c] << ']';
    }
  // One-way doors: [cell, trigger cell on the side they open from].
  o << "],\"doors\":[";
  for (std::size_t i = 0; i < doors.size(); ++i)
    o << (i ? "," : "") << '[' << doors[i].cell << ',' << doors[i].trigger << ']';
  // Spike traps: [cell, state (0 down, 1 rising, 2 raised)].
  o << "],\"spikes\":[";
  for (std::size_t i = 0; i < spikes.size(); ++i)
    o << (i ? "," : "") << '[' << spikes[i].cell << ',' << int(spikeState(spikes[i])) << ']';
  o << "],\"confirmation\":";
  if (confirmId < 0)
    o << "null";
  else
    o << "{\"id\":" << confirmId << ",\"at\":" << confirmAt << '}';
  o << ",\"result\":";
  if (!ended)
    o << "null";
  else {
    o << "{\"winner\":";
    if (result.winner < 0)
      o << "null";
    else
      o << result.winner;
    o << ",\"matchOver\":" << boolstr(result.matchOver) << ",\"matchWinner\":";
    if (result.matchWinner < 0)
      o << "null";
    else
      o << result.matchWinner;
    o << '}';
  }
  o << '}';
  return o.str();
}
} // namespace skirmish
