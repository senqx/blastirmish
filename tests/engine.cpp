#include "arena.hpp"
#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <iostream>
#include <limits>
#include <set>
using namespace skirmish;
void check(bool value, const char *why) {
  if (!value) {
    std::cerr << why << '\n';
    std::exit(1);
  }
}
// A fixed open board for mechanic tests: every tile inside the outer ring is
// floor except pillars on even coordinates, and players stand in its corners
// (1,1), (13,1), (13,11) and (1,11), independent of the map layouts.
void empty(Arena &a) {
  for (int y = 1; y < Height - 1; ++y)
    for (int x = 1; x < Width - 1; ++x)
      a.grid[y][x] = x % 2 == 0 && y % 2 == 0 ? Solid : Floor;
  for (auto &p : a.players) {
    p.x = p.previousX = p.id == 0 || p.id == 3 ? 1 : Width - 2;
    p.y = p.previousY = p.id < 2 ? 1 : Height - 2;
  }
}
int main() {
  for (int map = 0; map < 2; ++map) {
    Arena selected(42, map);
    for (int round = 0; round < 3; ++round) {
      check(int(selected.layout) == map, "Selected map persists across rounds");
      selected.resetRound();
    }
  }
  {
    Arena deadline;
    empty(deadline);
    deadline.hazardCells.clear();
    deadline.botControlled.fill(false);
    for (int i = 1; i < 4; ++i)
      deadline.sitOutRound(i);
    deadline.time = RoundLimit - SimulationStep;
    deadline.tick(SimulationStep, false);
    check(deadline.ended && deadline.result.winner == 0,
          "A survivor at the deadline cannot be stuck waiting for confirmation");
  }
  Arena invalidMap(42, 99);
  check(invalidMap.layout == Layout::Big, "Invalid layout falls back to Big");
  check(Arena(42, 0, 150).botSkill[1] == MaxBotSkill && Arena(42, 0, -5).botSkill[1] == 0,
        "Bot skill is clamped to 0-110%");
  for (int skill : {0, 60, 110}) {
    Arena settings(42, 1, skill);
    settings.resetRound();
    check(settings.botSkill[2] == skill, "Bot skill persists between rounds");
    for (const auto &p : settings.players)
      check(p.speed == 6.25 && p.range == 2 && p.capacity == 1,
            "Bot skill keeps starting abilities equal");
    Arena retreat(42, 0, skill);
    empty(retreat);
    auto &bot = retreat.players[1];
    bot.x = 3.2;
    bot.y = 2;
    bot.botPreviousCell = 3 + 2 * Width;
    bot.botTargetX = 4;
    bot.botTargetY = 2;
    retreat.grid[2][4] = Void;
    retreat.bots();
    check(bot.botTargetX == 3 && bot.inputX < 0,
          "Bots retreat when their destination collapses mid-step");
  }
  Arena pocket(42, 0, MaxBotSkill);
  for (auto &row : pocket.grid)
    row.fill(Solid);
  pocket.players[0].x = pocket.players[0].y = 3;
  pocket.grid[3][3] = Floor;
  pocket.grid[3][4] = Fragile;
  pocket.time = HazardStart;
  pocket.hazardCells.clear();
  check(!pocket.hasHazardEscape(0), "An uncleared crate seals the last escape");
  pocket.grid[3][4] = Floor;
  check(pocket.hasHazardEscape(0), "Clearing the crate opens a reachable refuge");
  pocket.hazardCells.push_back({3 * Width + 4, HazardStart + .1});
  check(!pocket.hasHazardEscape(0), "An exit closing before arrival is unsafe");

  Arena seeker(42, 0, MaxBotSkill);
  empty(seeker);
  seeker.players[0].alive = false;
  seeker.players[1].x = 3;
  seeker.players[1].y = 3;
  seeker.players[1].nextThink = 0;
  seeker.pickups.push_back({4, 3, Speed});
  seeker.bots();
  check(seeker.players[1].botTargetX == 4 && seeker.players[1].botTargetY == 3,
        "Bots deliberately approach a nearby useful power-up");
  // A bomb is only placed with a verified escape, however eager the brain.
  BotBrain eager = StarterBrain;
  eager.bomb.linear[BombBias] = 10;
  const auto corridor = [&](bool exit) {
    Arena arena(42, 0, MaxBotSkill);
    for (auto &row : arena.grid)
      row.fill(Solid);
    arena.botControlled.fill(false);
    arena.botControlled[1] = true;
    arena.brains[1] = &eager;
    arena.players[1].x = 1;
    arena.players[1].y = 1;
    arena.grid[1][1] = arena.grid[1][2] = Floor;
    arena.grid[1][3] = Fragile;
    if (exit)
      arena.grid[2][2] = Floor;
    arena.bots();
    return !arena.bombs.empty();
  };
  check(!corridor(false), "Bots never bomb themselves into a dead end");
  check(corridor(true), "Bots bomb a crate when an escape exists");
  Arena realtime(42), accelerated(42);
  realtime.botControlled.fill(true);
  accelerated.botControlled.fill(true);
  for (int frame = 0; frame < 240; ++frame)
    realtime.tick(SimulationStep, true);
  for (int burst = 0; burst < 24; ++burst)
    accelerated.tick(10 * SimulationStep, true);
  check(std::abs(realtime.time - accelerated.time) < 1e-8,
        "Fast simulation preserves elapsed game time");
  for (int id = 0; id < 4; ++id)
    check(std::hypot(realtime.players[id].x - accelerated.players[id].x,
                     realtime.players[id].y - accelerated.players[id].y) < 1e-8 &&
              realtime.players[id].alive == accelerated.players[id].alive,
          "Ten-step bursts preserve bot movement and survival");
  Arena a;
  empty(a);
  check(a.place(0), "Place bomb");
  check(!a.place(0), "Capacity limit");
  check(a.move(0, 1, 0), "Leave bomb");
  a.tick(.16, false);
  a.move(0, -1, 0);
  a.tick(.16, false);
  check(a.players[0].x > 1.75, "Cannot reenter bomb");
  a.move(0, 0, 0);
  a.tick(2.18, false);
  check(a.bombs.empty(), "Fuse expires");
  check(!a.players[0].alive, "Own bomb lethal");
  check(a.players[0].eliminatedBy == 0 && a.players[0].eliminations == 0,
        "Self-elimination is attributed without rewarding a kill");
  Arena credited;
  empty(credited);
  credited.players[1].x = 2;
  credited.players[1].y = 1;
  credited.place(0);
  credited.tick(Fuse, false);
  check(credited.players[1].eliminatedBy == 0 && credited.players[0].eliminations == 1,
        "Opponent elimination is credited to the bomb owner once");
  check(credited.players[1].blastX == 1 && credited.players[1].blastY == 1,
        "Elimination preserves the detonated bomb origin for knockback");
  check(credited.json().find("\"blastX\":1") != std::string::npos,
        "Blast origin crosses the presentation snapshot");
  auto isolated = [](Arena &arena) {
    empty(arena);
    arena.botControlled.fill(false);
    arena.players[0].x = 13;
    arena.players[0].y = 11;
    arena.players[1].x = 5;
    arena.players[1].y = 1;
    arena.players[2].x = 13;
    arena.players[2].y = 1;
    arena.players[3].x = 1;
    arena.players[3].y = 11;
  };
  Arena brittle;
  isolated(brittle);
  brittle.theme = Theme::Ice;
  brittle.players[1].x = 11;
  brittle.grid[1][2] = Fragile;
  brittle.bombs = {{10, 0, 1, 1, 3, 0}, {11, 0, 3, 1, 3, 0}};
  brittle.tick(.01, false);
  check(brittle.iceHits[Width + 2] == 1 && brittle.tile(2, 1) == Floor,
        "One fire exposure cracks ice beneath a broken crate; overlapping blasts count once");
  brittle.tick(.1, false);
  check(brittle.iceHits[Width + 2] == 1, "Persistent fire does not repeatedly damage ice");
  brittle.tick(FireDuration, false);
  brittle.bombs = {{12, 0, 1, 1, 3, brittle.time}};
  brittle.tick(.01, false);
  check(brittle.tile(2, 1) == Floor && brittle.iceHits[Width + 2] == 2,
        "Two separate exposures leave weakened but walkable ice");
  brittle.tick(FireDuration + .01, false);
  brittle.players[1].x = 11;
  brittle.players[1].y = 1;
  brittle.bombs = {{13, 0, 1, 1, 3, brittle.time}};
  brittle.tick(.01, false);
  check(brittle.tile(2, 1) == Floor && brittle.iceHits[Width + 2] == 3,
        "Three exposures leave ice walkable");
  brittle.tick(FireDuration + .01, false);
  brittle.players[1].x = 2;
  brittle.bombs = {{14, 0, 1, 1, 3, brittle.time}};
  brittle.tick(.01, false);
  check(brittle.tile(2, 1) == Void && brittle.iceHits[Width + 2] == 4,
        "The fourth separate exposure collapses ice");
  check(!brittle.players[1].alive && brittle.players[1].eliminatedBy == 0 &&
            !brittle.players[1].selfEliminated,
        "Bomb-induced ice collapse credits the attacking player");
  check(brittle.tile(2, 2) == Solid && brittle.iceHits[2 * Width + 2] == 0,
        "Solid blocks are not weakened by ice damage");
  check(brittle.json().find("\"iceDamage\":[") != std::string::npos,
        "Ice damage reaches presentation snapshots");
  brittle.resetRound();
  check(std::all_of(brittle.iceHits.begin(), brittle.iceHits.end(), [](auto n) { return n == 0; }),
        "Ice damage resets between rounds");
  Arena causal;
  isolated(causal);
  causal.bombs = {{10, 0, 1, 1, 2, 0}, {11, 1, 3, 1, 3, 99}};
  causal.tick(.01, false);
  check(!causal.players[1].alive && causal.players[1].eliminatedBy == 0 &&
            causal.players[1].lethalBombOwner == 1 && !causal.players[1].selfEliminated,
        "A triggers B's bomb: B's death is credited to A, not suicide");
  check(causal.players[0].eliminations == 1, "Chain elimination is counted exactly once");
  Arena multiChain;
  isolated(multiChain);
  multiChain.players[2].x = 9;
  multiChain.players[2].y = 1;
  multiChain.bombs = {{10, 0, 1, 1, 2, 0}, {11, 1, 3, 1, 3, 99}, {12, 2, 6, 1, 3, 99}};
  multiChain.tick(.01, false);
  check(multiChain.players[2].eliminatedBy == 0 && multiChain.players[2].lethalBombOwner == 2,
        "Multi-hop chains retain their initiating player's credit");
  Arena simultaneous;
  isolated(simultaneous);
  simultaneous.bombs = {{10, 0, 1, 1, 2, 0}, {11, 1, 3, 1, 3, 0}};
  simultaneous.tick(.01, false);
  check(simultaneous.players[1].eliminatedBy == 1 && simultaneous.players[1].selfEliminated,
        "An independently expired fuse remains a self-bomb, not a stolen chain kill");
  Arena overlap;
  isolated(overlap);
  overlap.bombs = {{10, 0, 2, 1, 3, 0}, {11, 2, 8, 1, 3, 0}};
  overlap.tick(.01, false);
  check(overlap.players[1].eliminatedBy == 0 && overlap.players[1].lethalBombId == 10,
        "Overlapping independent fire uses deterministic attribution, not the last writer");
  Arena reverseOverlap;
  isolated(reverseOverlap);
  reverseOverlap.bombs = {{11, 2, 8, 1, 3, 0}, {10, 0, 2, 1, 3, 0}};
  reverseOverlap.tick(.01, false);
  check(reverseOverlap.players[1].eliminatedBy == overlap.players[1].eliminatedBy,
        "Attribution does not depend on bomb vector order");
  Arena movedBomb;
  isolated(movedBomb);
  movedBomb.bombs = {{11, 1, 3, 1, 3, 0}};
  movedBomb.bombs[0].movedBy = 0;
  movedBomb.tick(.01, false);
  check(movedBomb.players[1].eliminatedBy == 0 && !movedBomb.players[1].selfEliminated,
        "Bomb manipulation metadata transfers causal credit to the mover");
  Arena lavaDeath;
  isolated(lavaDeath);
  lavaDeath.grid[1][5] = Void;
  lavaDeath.tick(.01, false);
  check(lavaDeath.players[1].selfEliminated && lavaDeath.players[1].eliminatedBy == -1,
        "Unforced lava death is self-elimination without an opponent kill");
  Arena collapse;
  isolated(collapse);
  collapse.hazardCells = {{1 * Width + 5, 0}};
  collapse.tick(.01, false);
  check(!collapse.players[1].alive && !collapse.players[1].selfEliminated &&
            collapse.players[1].eliminatedBy == -1,
        "Ground collapsing under a player is a hazard loss, not a self-elimination");
  Arena crateCredit;
  isolated(crateCredit);
  crateCredit.grid[1][5] = Fragile;
  crateCredit.players[1].x = 7;
  crateCredit.bombs = {{10, 0, 1, 1, 2, 0}, {11, 1, 3, 1, 3, 99}};
  crateCredit.tick(.01, false);
  check(crateCredit.players[0].cratesDestroyed == 1 && crateCredit.players[1].cratesDestroyed == 0,
        "Chain-caused crate destruction is credited once to its initiator");
  Arena pickupCredit;
  isolated(pickupCredit);
  pickupCredit.pickups = {{5, 1, Range}};
  pickupCredit.tick(.01, false);
  check(pickupCredit.players[1].upgradesCollected == 1,
        "Useful power-up collection is counted by the engine");
  Arena b;
  empty(b);
  b.grid[1][3] = Fragile;
  b.place(0);
  b.players[0].y = 3;
  b.tick(2.5, false);
  check(b.grid[1][3] == Floor, "Block breaks");
  check(!b.fire.count(1 * Width + 4), "Block shields behind it");
  Arena c;
  empty(c);
  c.bombs = {{1, 0, 1, 1, 3, 1}, {2, 1, 3, 1, 3, 99}};
  c.tick(1, false);
  check(c.bombs.empty(), "Chain reaction");
  check(c.fire.count(Width + 6), "Chained blast reaches further");
  Arena hole;
  empty(hole);
  hole.grid[1][2] = Void;
  const auto acrossHole = hole.blastCells({1, 0, 1, 1, 3, 0});
  check(std::find(acrossHole.begin(), acrossHole.end(), Width + 3) != acrossHole.end(),
        "A hole does not block an explosion");
  hole.bombs = {{1, 0, 1, 1, 3, 0}, {2, 1, 3, 1, 3, 99}};
  hole.tick(.01, false);
  check(hole.bombs.empty() && hole.fire.count(Width + 4), "Chain reactions pass over holes");
  Arena d;
  for (int i = 1; i < 4; ++i)
    d.players[i].alive = false;
  d.tick(.1, false);
  check(!d.ended, "Victory is provisional");
  d.fire[int(d.players[0].y) * Width + int(d.players[0].x)] = 99;
  d.tick(1, false);
  check(d.ended && d.result.winner == -1, "Death at boundary draws");
  Arena e;
  for (int i = 1; i < 4; ++i)
    e.players[i].alive = false;
  e.tick(.1, false);
  e.tick(1, false);
  check(e.result.winner == 0 && e.scores[0] == 1, "Confirmed victory scores");
  double t = e.time;
  e.tick(1, false);
  check(e.time == t, "Round freezes");
  Arena f;
  for (auto &p : f.players) {
    p.x = 9;
    p.y = 5;
  }
  f.grid[5][9] = Floor;
  f.tick(RoundLimit, false);
  check(f.ended && f.result.winner == -1, "Full map collapse");
  for (auto p : f.players)
    check(!p.alive, "Nobody survives collapse");
  Arena clock;
  clock.tick(HazardStart - .01, false);
  check(clock.consumed == 0, "Collapse waits until the hazard starts");
  clock.tick(10, false);
  check(clock.consumed > 0, "Hazard starts after its warning");
  check(RoundLimit - HazardStart == 60, "Collapse covers map within another minute");
  std::array<bool, 2> layouts{};
  for (unsigned seed = 1; seed <= 30; ++seed) {
    Arena hazard(seed, seed % 2);
    layouts[int(hazard.layout)] = true;
    check(hazard.hazardCells.size() == (hazard.layout == Layout::Small ? 9 * 7 : 11 * 9),
          "Hazard covers every inner tile");
    check(std::abs(hazard.hazardCells.front().at - hazard.warningDuration() - HazardStart) < 1e-8,
          "First hazard warning starts with the hazard");
    check(std::abs(hazard.hazardCells.back().at - RoundLimit) < 1e-8,
          "Last hazard reaches deadline");
    const int last = hazard.hazardCells.back().cell;
    for (auto &p : hazard.players) {
      p.x = last % Width;
      p.y = last / Width;
    }
    hazard.grid[last / Width][last % Width] = Floor;
    hazard.time = RoundLimit - .01;
    hazard.tick(.01, false);
    check(hazard.ended && hazard.result.winner == -1, "All final survivors are consumed");
    for (int y = 1; y < Height - 1; ++y)
      for (int x = 1; x < Width - 1; ++x)
        check(hazard.grid[y][x] == Void, "No playable tile remains at the round limit");
    const int layout = int(hazard.layout);
    hazard.resetRound();
    check(int(hazard.layout) == layout, "Rounds retain their selected layout");
  }
  check(layouts[0] && layouts[1], "All map hazards validated");
  Arena warningFilter(19);
  warningFilter.time = HazardStart;
  for (auto &row : warningFilter.grid)
    row.fill(Solid);
  check(warningFilter.json().find("\"warnings\":[]") == std::string::npos,
        "Ground beneath solid blocks receives warnings");
  for (auto &row : warningFilter.grid)
    row.fill(Fragile);
  check(warningFilter.json().find("\"warnings\":[]") == std::string::npos,
        "Ground beneath crates receives warnings");
  for (Tile cover : {Solid, Fragile}) {
    Arena underBlock(19);
    const auto first = underBlock.hazardCells.front();
    underBlock.grid[first.cell / Width][first.cell % Width] = cover;
    underBlock.time = first.at - .01;
    underBlock.tick(.01, false);
    check(underBlock.tile(first.cell % Width, first.cell / Width) == Void,
          "Global hazard collapses ground and its covering block");
  }
  int edgeStarts = 0, interiorStarts = 0;
  for (unsigned seed = 0; seed < 128; seed++) {
    Arena biased(seed);
    const int c = biased.hazardCells.front().cell, x = c % Width, y = c / Width,
              edge = 1 + biased.inset();
    if (x == edge || x == Width - 1 - edge || y == edge || y == Height - 1 - edge)
      ++edgeStarts;
    else
      ++interiorStarts;
  }
  check(edgeStarts >= 90, "Collapse starts strongly favor exposed island edges");
  check(interiorStarts > 0, "Interior fractures remain possible");
  std::array<bool, 2> symmetricLayouts{};
  for (unsigned seed = 0; seed < 64; seed++) {
    for (int map = 0; map < 2; ++map) {
      Arena symmetric(seed, map);
      symmetricLayouts[int(symmetric.layout)] = true;
      for (int y = 0; y < Height; y++)
        for (int x = 0; x < Width; x++) {
          check(symmetric.grid[y][x] == symmetric.grid[y][Width - 1 - x],
                "Map mirrors left and right");
          check(symmetric.grid[y][x] == symmetric.grid[Height - 1 - y][x],
                "Map mirrors top and bottom");
        }
      for (const auto &p : symmetric.players) {
        const int x = int(p.x), y = int(p.y);
        check(symmetric.tile(x, y) == Floor, "Symmetric map preserves safe spawns");
      }
      symmetric.resetRound();
    }
  }
  check(symmetricLayouts[0] && symmetricLayouts[1], "All map types checked for symmetry");
  {
    // Pillars are fixed; crates are placed afresh (and mirrored) every round.
    Arena crates(5);
    const auto before = crates.grid;
    crates.resetRound();
    bool moved = false;
    for (int y = 0; y < Height; ++y)
      for (int x = 0; x < Width; ++x) {
        moved = moved || (before[y][x] == Fragile) != (crates.grid[y][x] == Fragile);
        check((before[y][x] == Solid) == (crates.grid[y][x] == Solid), "Pillars never move");
      }
    check(moved, "Crates are placed randomly each round");
  }
  Arena randomA(7), randomB(8);
  bool different = false;
  for (std::size_t i = 0; i < randomA.hazardCells.size(); ++i)
    different = different || randomA.hazardCells[i].cell != randomB.hazardCells[i].cell;
  check(different, "Crack origins and growth vary with the map seed");
  Arena replay1(42), replay2(42);
  for (int i = 0; i < 600; ++i) {
    const int direction = (i / 60) % 4;
    replay1.move(0,
                 direction == 0   ? 1
                 : direction == 2 ? -1
                                  : 0,
                 direction == 1   ? 1
                 : direction == 3 ? -1
                                  : 0);
    replay2.move(0,
                 direction == 0   ? 1
                 : direction == 2 ? -1
                                  : 0,
                 direction == 1   ? 1
                 : direction == 3 ? -1
                                  : 0);
    if (i % 150 == 0) {
      replay1.place(0);
      replay2.place(0);
    }
    replay1.tick(SimulationStep);
    replay2.tick(SimulationStep);
  }
  // The terrain revision is a per-arena cache key, not game state.
  replay2.terrainRevision = replay1.terrainRevision;
  check(replay1.json() == replay2.json(), "Seeded simulations replay deterministically");
  Arena invalid;
  invalid.finish(4);
  check(!invalid.ended, "Invalid winner rejected safely");
  check(!invalid.move(-1, 1, 0) && !invalid.move(4, 1, 0), "Invalid player indices rejected");
  const auto before = invalid.json();
  invalid.tick(-1);
  invalid.tick(NAN);
  check(before == invalid.json(), "Invalid time steps leave state unchanged");
  Arena g;
  empty(g);
  g.pickups = {{1, 1, Speed}};
  g.tick(.01, false);
  check(g.players[0].speed > 6.25, "Speed pickup");
  g.pickups = {{1, 1, Range}, {1, 1, Capacity}};
  g.tick(.01, false);
  check(g.players[0].range == 3 && g.players[0].capacity == 2, "Range and capacity");
  for (int n = 0; n < 20; ++n) {
    g.pickups = {{1, 1, Speed}, {1, 1, Range}, {1, 1, Capacity}};
    g.tick(.01, false);
  }
  check(g.players[0].range == 6 && g.players[0].capacity == 3 && g.players[0].speed <= 10,
        "Upgrade caps");
  for (int size = 0; size < 2; ++size) {
    int drops = 0;
    for (unsigned seed = 0; seed < 800; ++seed) {
      Arena h(seed, size);
      empty(h);
      h.grid[1][3] = Fragile;
      h.players[0].y = 3;
      h.bombs = {{1, 0, 1, 1, 3, 0}};
      h.tick(.01, false);
      drops += !h.pickups.empty();
    }
    check(std::abs(drops / 800.0 - (size ? .45 : .30)) < .055,
          "Small maps drop more upgrades per crate");
  }
  for (int theme = 0; theme < ThemeCount; ++theme)
    for (int size = 0; size < 2; ++size) {
      double coverage = 0;
      for (unsigned seed = 0; seed < 96; ++seed) {
        Arena a(seed, size);
        a.configureMatch(theme, 15, 14, -1);
        int sites = 0, crates = 0;
        for (int y = 0; y < Height; ++y)
          for (int x = 0; x < Width; ++x) {
            auto t = a.tile(x, y);
            if (t != Floor && t != Fragile)
              continue;
            const auto c = y * Width + x;
            bool reserved =
                a.conveyors[c] || (theme == int(Theme::Jungle) && std::abs(x - Width / 2) <= 2 &&
                                   std::abs(y - Height / 2) <= 1);
            for (const auto &p : a.players)
              reserved |= std::abs(x - p.x) + std::abs(y - p.y) <= 1 ||
                          (y == p.y && std::abs(x - p.x) == 2);
            for (const auto &d : a.doors)
              reserved |= d.trigger == c;
            for (const auto &sp : a.spikes)
              reserved |= sp.cell == c;
            if (reserved) {
              check(t == Floor, "Spawn exits and map features stay clear");
              continue;
            }
            sites++;
            crates += t == Fragile;
            check(t == a.tile(Width - 1 - x, y) && t == a.tile(x, Height - 1 - y),
                  "Crate groups mirror both axes");
          }
        if (!(sites && crates * 2 >= sites && crates * 5 <= sites * 4))
          std::cerr << "theme " << theme << " size " << size << " seed " << seed << " sites "
                    << sites << " crates " << crates << "\n";
        check(sites && crates * 2 >= sites && crates * 5 <= sites * 4,
              "Crates cover 50 to 80 percent of eligible tiles");
        coverage += double(crates) / sites;
      }
      check(coverage / 96 > .65, "Coverage favors fuller boards");
    }
  Arena match;
  for (int n = 0; n < 3; ++n) {
    match.finish(0);
    if (n < 2)
      match.resetRound();
  }
  check(match.result.matchOver && match.result.matchWinner == 0, "First to three");
  Arena draws;
  for (int n = 0; n < 7; ++n) {
    draws.finish(-1);
    if (n < 6)
      draws.resetRound();
  }
  check(draws.result.matchOver && draws.result.matchWinner == -1, "Seven drawn rounds");
  Arena smooth;
  empty(smooth);
  smooth.move(0, 1, 0);
  smooth.tick(1.0 / 60, false);
  check(smooth.players[0].x > 1 && smooth.players[0].x < 1.2, "Fractional continuous movement");
  const double position = smooth.players[0].x;
  smooth.move(0, 0, 0);
  smooth.tick(.1, false);
  check(smooth.players[0].x > position && smooth.players[0].x - position < .16,
        "Release coasts a small distance");
  const double stopped = smooth.players[0].x;
  smooth.tick(.1, false);
  check(smooth.players[0].x == stopped, "Friction brings movement to rest");
  smooth.coastDuration = .3;
  smooth.move(0, 1, 0);
  smooth.tick(.02, false);
  const double icyStart = smooth.players[0].x;
  smooth.move(0, 0, 0);
  smooth.tick(.4, false);
  check(smooth.players[0].x - icyStart > .8, "Longer coast models slippery ground");
  Arena one;
  empty(one);
  one.move(0, 1, 0);
  one.tick(.1, false);
  Arena split;
  empty(split);
  split.move(0, 1, 0);
  for (int n = 0; n < 10; ++n)
    split.tick(.01, false);
  check(std::abs(one.players[0].x - split.players[0].x) < 1e-8, "Movement integrates over time");
  Arena diagonal;
  empty(diagonal);
  diagonal.players[0].x = 5;
  diagonal.players[0].y = 5;
  diagonal.move(0, 1, 1);
  diagonal.tick(.05, false);
  check(diagonal.players[0].y == 5 && diagonal.players[0].x > 5,
        "Diagonal input stays on a grid lane");
  diagonal.move(0, 0, 1);
  diagonal.tick(.13, false);
  check(diagonal.players[0].x == 5 && diagonal.players[0].y > 5,
        "Buffered turn aligns to an open tile center");
  // In a sealed corridor a bot must never plant a bomb with no refuge.
  Arena trapped;
  for (auto &row : trapped.grid)
    row.fill(Solid);
  for (int i = 0; i < 4; ++i) {
    int x = 1 + i * 3;
    trapped.grid[1][x] = Floor;
    trapped.grid[1][x + 1] = Fragile;
    trapped.players[i].x = x;
    trapped.players[i].y = 1;
  }
  trapped.tick(12, true);
  check(trapped.bombs.empty(), "Bots reject bombs without an escape route");
  for (const auto &p : trapped.players)
    check(p.alive, "Trapped bots do not kill themselves");
  Arena active;
  empty(active);
  const auto starts = active.players;
  std::array<bool, 4> moved{};
  for (int n = 0; n < 120; ++n) {
    active.tick(SimulationStep, true);
    for (int id = 1; id < 4; ++id)
      moved[id] = moved[id] || std::hypot(active.players[id].x - starts[id].x,
                                          active.players[id].y - starts[id].y) > .1;
  }
  for (int id = 1; id < 4; ++id)
    check(moved[id], "Each bot moves through open lanes");
  int survivors = 0;
  for (unsigned seed = 1; seed <= 20; ++seed) {
    Arena practice(seed);
    practice.tick(6, true);
    for (int id = 1; id < 4; ++id)
      survivors += practice.players[id].alive;
  }
  check(survivors >= 48, "Bots usually survive the opening six seconds");
  Arena lane;
  empty(lane);
  lane.players[0].x = 3;
  lane.players[0].y = 3;
  lane.grid[3][2] = Solid;
  lane.grid[3][4] = Fragile;
  lane.move(0, 1, 0);
  lane.tick(.1, false);
  check(lane.players[0].x == 3, "No sideways drift toward blocked connection");
  lane.move(0, -1, 0);
  lane.tick(.1, false);
  check(lane.players[0].x == 3, "No sideways drift toward solid wall");
  Arena late;
  empty(late);
  late.players[0].x = 3.1;
  late.players[0].y = 3;
  late.players[0].travelX = 1;
  late.move(0, 0, 1);
  late.tick(.05, false);
  check(late.players[0].x == 3 && late.players[0].y > 3,
        "Late turn aligns smoothly to nearby junction");
  Arena crossing;
  empty(crossing);
  crossing.players[0].x = 3;
  crossing.players[0].y = 1;
  crossing.players[1].x = 5;
  crossing.players[1].y = 1;
  crossing.move(0, 1, 0);
  crossing.move(1, -1, 0);
  crossing.tick(.16, false);
  check(std::abs(crossing.players[0].x - 4) < 1e-8 && std::abs(crossing.players[1].x - 4) < 1e-8,
        "Players may occupy the same position");
  crossing.tick(.16, false);
  check(crossing.players[0].x > crossing.players[1].x, "Players pass through one another");
  Arena wall;
  empty(wall);
  wall.grid[1][0] = Solid;
  wall.move(0, -1, 0);
  wall.tick(.2, false);
  check(wall.players[0].x >= .75, "Body does not overlap solid terrain");
  for (double x : {1.26, 1.49, 1.5, 1.51}) {
    Arena edge;
    empty(edge);
    edge.grid[1][2] = Void;
    edge.players[0].x = x;
    edge.tick(SimulationStep, false);
    check(edge.players[0].alive == (x <= 1.5), "Lava requires majority tile occupancy");
  }
  Arena dimensions;
  check(Width - 2 == 13 && Height - 2 == 11, "The grid is 15 by 13 tiles with an outer ring");
  Arena island;
  check(island.tile(0, 1) == Void && island.tile(14, 9) == Void,
        "Arena is surrounded by lava holes");
  island.move(0, -1, 0);
  island.tick(.2, false);
  check(island.players[0].alive, "Volcano rim prevents walking into lava");
  for (Theme theme : {Theme::Volcano, Theme::Desert, Theme::Ice}) {
    Arena gap;
    empty(gap);
    gap.theme = theme;
    gap.grid[1][2] = Void;
    gap.move(0, 1, 0);
    gap.tick(.3, false);
    check(gap.players[0].alive == (theme != Theme::Ice),
          "Only Frostfall permits stepping into an existing hole on these maps");
    if (gap.players[0].alive) {
      gap.move(0, 0, 0);
      gap.hazardCells = {{Width + 1, gap.time + SimulationStep}};
      gap.tick(.05, false);
      check(!gap.players[0].alive, "A protected edge does not protect against a new collapse");
    }
  }
  Arena fragile;
  empty(fragile);
  fragile.grid[1][2] = Fragile;
  fragile.move(0, 1, 0);
  fragile.tick(.3, false);
  check(fragile.players[0].x <= 1.25, "Cannot tunnel through fragile blocks");
  Arena speed;
  empty(speed);
  speed.players[0].speed = 10;
  speed.move(0, 1, 0);
  speed.tick(.05, false);
  check(std::abs(speed.players[0].x - 1.5) < 1e-8, "Speed upgrade increases continuous velocity");
  Arena snap;
  empty(snap);
  snap.players[0].x = 1.2;
  check(snap.place(0) && snap.bombs[0].x == 1, "Bomb snaps to tile, player does not");
  Arena edge;
  empty(edge);
  edge.players[0].x = 1.7;
  edge.fire[Width + 1] = 99;
  edge.tick(.01, false);
  check(!edge.players[0].alive && edge.players[0].deathX == 2,
        "Body touching fire dies and records its death tile");
  Arena configured;
  check(configured.configureMatch(0, 6, 0, -1) && !configured.players[0].alive,
        "A successor can start with human seats one and two and an empty first seat");
  check(!configured.configureMatch(0, 6, 6, -1), "A match still needs a human participant");
  check(!configured.configureMatch(0, 1, 0, -1), "Solo rooms cannot start");
  check(!configured.configureMatch(0, 15, 14, 1), "Unbalanced teams cannot start");
  check(configured.configureMatch(0, 3, 2, -1), "Human plus one bot can start");
  check(!configured.players[2].alive && !configured.players[3].alive,
        "Empty lobby slots are not spawned");
  configured.finish(0);
  configured.resetRound();
  check(!configured.players[2].alive && configured.scores[0] == 1,
        "Lineup and score persist between rounds");
  Arena teamArena;
  check(teamArena.configureMatch(0, 15, 14, 6), "Two balanced teams can start");
  teamArena.players[1].alive = teamArena.players[2].alive = false;
  teamArena.tick(1.02, false);
  check(teamArena.ended && teamArena.scores[0] == 1 && teamArena.scores[3] == 1 &&
            teamArena.scores[1] == 0,
        "Surviving teammates share a round victory");
  teamArena.resetRound();
  teamArena.players[1].alive = teamArena.players[2].alive = false;
  teamArena.tick(.6, false);
  teamArena.players[0].alive = teamArena.players[3].alive = false;
  teamArena.tick(.01, false);
  check(teamArena.result.winner == -1, "Last team dying inside confirmation window draws");
  // Check random crate groups and gate placement, not only one favourable seed.
  for (int theme = 0; theme < ThemeCount; ++theme)
    for (int layout = 0; layout < 2; ++layout)
      for (unsigned seed = 1; seed <= 32; ++seed) {
        Arena board(seed, layout);
        board.configureMatch(theme, 15, 0, -1);
        for (int y = 0; y < Height; ++y)
          for (int x = 0; x < Width; ++x)
            check(board.tile(x, y) == board.tile(Width - 1 - x, y) &&
                      board.tile(x, y) == board.tile(x, Height - 1 - y),
                  "Opening terrain must match across all four seats");
        for (const auto &p : board.players) {
          const int x = int(p.x), y = int(p.y);
          check(board.tile(x, y) == Floor &&
                    board.tile(x + (x < Width / 2 ? 1 : -1), y) == Floor &&
                    board.tile(x, y + (y < Height / 2 ? 1 : -1)) == Floor,
                "Each starting corner has two clear inward exits");
        }
      }
  for (int theme = 0; theme < ThemeCount; ++theme)
    for (int layout = 0; layout < 2; ++layout) {
      Arena themed(42, layout, 1);
      check(themed.configureMatch(theme, 15, 14, -1),
            "Every arena and layout accepts a valid room");
      for (int y = 0; y < Height; ++y)
        for (int x = 0; x < Width; ++x)
          check(themed.grid[y][x] == themed.grid[y][Width - 1 - x] &&
                    themed.grid[y][x] == themed.grid[Height - 1 - y][x],
                "All themed layouts are symmetric");
      const int inset = layout == 1 ? 2 : 1;
      check(themed.tile(inset, inset) == (theme == 0 ? Void : Solid),
            "Only Volcano starts with an open rim");
      themed.finish(0);
      themed.resetRound();
      check(int(themed.theme) == theme && int(themed.layout) == layout,
            "Theme and layout stay fixed for a match");
      themed.time = RoundLimit - SimulationStep;
      themed.tick(SimulationStep, false);
      // Classic fills the arena with walls; every other hazard removes the ground.
      check(std::all_of(themed.grid.begin(), themed.grid.end(),
                        [&](const auto &row) {
                          return std::all_of(row.begin(), row.end(), [&](Tile tile) {
                            return theme == int(Theme::Classic) ? tile == Solid || tile == Void
                                                                : tile == Void || tile == Hazard;
                          });
                        }),
            "Every hazard consumes all safe ground by the round limit");
    }
  Arena thorns;
  thorns.configureMatch(1, 3, 2, -1);
  empty(thorns);
  thorns.grid[1][1] = Hazard;
  thorns.players[0].x = 1;
  thorns.players[0].y = 1;
  thorns.tick(.01, false);
  check(!thorns.players[0].alive, "Poison water eliminates a player standing in it");
  const int gate = thorns.doors.front().cell;
  thorns.grid[gate / Width][gate % Width] = Hazard;
  thorns.tick(.01, false);
  check(thorns.tile(gate % Width, gate / Width) == Hazard, "Gates cannot restore flooded ground");
  for (int theme = 1; theme < 4; ++theme) {
    Arena front;
    front.configureMatch(theme, 15, 14, -1);
    auto priority = [&](int c) {
      int x = c % Width - Width / 2, y = c / Width - Height / 2;
      return theme == 1   ? std::abs(x) + std::abs(y)
             : theme == 2 ? (x * (front.avalancheDirection == 1   ? 1
                                  : front.avalancheDirection == 3 ? -1
                                                                  : 0) +
                             y * (front.avalancheDirection == 2   ? 1
                                  : front.avalancheDirection == 0 ? -1
                                                                  : 0))
                          : x * x + y * y;
    };
    for (std::size_t i = 1; i < front.hazardCells.size(); ++i)
      check(theme == 2 ? front.hazardCells[i - 1].at <= front.hazardCells[i].at
                       : priority(front.hazardCells[i - 1].cell) <=
                             priority(front.hazardCells[i].cell) + (theme == 3 ? 24 : 0),
            "Theme fronts spread in their specified pattern (Lab sweeps within a band)");
  }
  Arena calm;
  isolated(calm);
  calm.theme = Theme::Ice;
  calm.avalancheDirection = 1;
  calm.players[0].x = 5;
  calm.players[0].y = 1;
  calm.time = RoundLimit - 15;
  calm.tick(.1, false);
  check(calm.players[0].x == 5, "Frostfall has no wind: an idle player stays put");
  check(calm.json().find("\"avalanche\":[1,0]") != std::string::npos,
        "The avalanche direction reaches the UI and LAN snapshots");
  Arena frozen;
  isolated(frozen);
  frozen.theme = Theme::Ice;
  frozen.tick(4.99, false);
  check(!frozen.players[0].frozen, "Stillness does not freeze a player before five seconds");
  frozen.tick(.02, false);
  check(frozen.players[0].frozen, "Five seconds of stillness creates an ice shell");
  check(!frozen.place(0) && frozen.bombs.empty() && frozen.players[0].bombsPlaced == 0,
        "Frozen player cannot place a bomb or consume capacity");
  const double frozenX = frozen.players[0].x;
  frozen.move(0, -1, 0);
  frozen.tick(.6, false);
  check(frozen.players[0].frozen && frozen.players[0].x == frozenX,
        "Movement gradually breaks the shell rather than moving immediately");
  frozen.move(0, 0, 0);
  frozen.tick(.2, false);
  check(frozen.players[0].frozen && frozen.players[0].breakIce < .4,
        "Ice cracks heal when escape input stops");
  frozen.tick(.3, false);
  check(frozen.players[0].breakIce == 0, "Idle shell fully recovers");
  frozen.move(0, -1, 0);
  frozen.tick(.61, false);
  check(frozen.players[0].frozen, "Interrupted attempts cannot bank escape progress");
  frozen.tick(.6, false);
  check(!frozen.players[0].frozen && frozen.players[0].x < frozenX,
        "Sustained movement breaks ice and resumes motion");
  check(frozen.place(0), "Bomb placement resumes after breaking out of ice");
  Arena protectedIce;
  isolated(protectedIce);
  protectedIce.theme = Theme::Ice;
  protectedIce.players[1].frozen = true;
  protectedIce.iceHits[Width + 5] = 3;
  protectedIce.bombs = {{10, 0, 4, 1, 3, 0}};
  protectedIce.tick(.01, false);
  check(protectedIce.players[1].alive && !protectedIce.players[1].frozen,
        "A bomb breaks the shell and releases its player unharmed");
  check(protectedIce.tile(5, 1) == Floor,
        "The shell also shields weakened ice directly beneath its player from that blast");
  protectedIce.tick(.2, false);
  check(protectedIce.players[1].alive,
        "Lingering fire from the shielded blast cannot immediately kill the released player");
  protectedIce.players[1].frozen = true;
  protectedIce.grid[1][5] = Hazard;
  protectedIce.tick(.01, false);
  check(!protectedIce.players[1].alive, "Ice shells do not protect against avalanche burial");
  Arena avalanche;
  avalanche.configureMatch(2, 15, 14, -1);
  check(avalanche.hazardCells.front().at == HazardStart &&
            avalanche.hazardCells.back().at == RoundLimit,
        "Avalanche sweeps the full iceberg over one minute");
  avalanche.time = RoundLimit - SimulationStep;
  avalanche.tick(SimulationStep, false);
  check(avalanche.tile(7, 6) == Hazard,
        "Avalanche covers ground with snow instead of destroying it");
  Arena gem;
  isolated(gem);
  gem.theme = Theme::Jungle;
  gem.gemTrial = true;
  gem.time = HazardStart;
  gem.gemCell = Width + 5;
  gem.tick(.01, false);
  check(gem.ended && gem.result.winner == 1, "Opt-in gem collection wins a round");
  Arena noGem;
  isolated(noGem);
  noGem.theme = Theme::Jungle;
  noGem.gemCell = Width + 5;
  noGem.time = HazardStart;
  noGem.tick(.01, false);
  check(!noGem.ended, "Gem victory is disabled in ordinary matches");
  Arena gemTie;
  isolated(gemTie);
  gemTie.theme = Theme::Jungle;
  gemTie.gemTrial = true;
  gemTie.time = HazardStart;
  gemTie.gemCell = Width + 5;
  gemTie.players[2].x = 5;
  gemTie.players[2].y = 1;
  gemTie.tick(.01, false);
  check(gemTie.ended && gemTie.result.winner == -1,
        "Simultaneous gem collection by opposing sides draws");
  Arena iceArena;
  iceArena.configureMatch(2, 3, 2, -1);
  empty(iceArena);
  iceArena.move(0, 1, 0);
  iceArena.tick(.1, false);
  iceArena.move(0, 0, 0);
  const double iceStart = iceArena.players[0].x;
  iceArena.tick(.2, false);
  check(iceArena.players[0].x > iceStart + .2, "Ice produces longer coasting");
  // Wildgrove one-way gates open only for someone on their trigger side.
  {
    Arena maze;
    maze.configureMatch(1, 3, 0, -1);
    const auto stand = [&](int c) {
      maze.grid[c / Width][c % Width] = Floor;
      maze.players[0].x = c % Width;
      maze.players[0].y = c / Width;
      maze.tick(.01, false);
    };
    const auto gate = maze.doors.front();
    const int far = 2 * gate.cell - gate.trigger;
    const auto at = [&](int c) { return maze.tile(c % Width, c / Width); };
    stand(far);
    check(at(gate.cell) == Solid, "A one-way gate stays shut from its far side");
    stand(gate.trigger);
    check(at(gate.cell) == Floor && at(maze.doors.back().cell) == Solid,
          "Approaching a gate from its trigger side opens only that gate");
    stand(1 + Width);
    check(at(gate.cell) == Solid, "A gate closes once the player moves on");
    for (const auto &d : maze.doors)
      check(std::abs(d.cell % Width - Width / 2) + std::abs(d.cell / Width - Height / 2) >= 4,
            "Gates sit away from the temple");
    check(maze.tile(7, 4) == Floor && maze.tile(7, 8) == Floor && maze.tile(5, 6) == Floor &&
              maze.tile(9, 6) == Floor,
          "The temple has four open entrances");
    check(maze.json().find("\"doors\":[[") != std::string::npos,
          "Doors and their trigger sides cross the snapshot boundary");
    // Each gate's opening side is random per round and mirrored with the map.
    std::set<int> sides, gateSpots;
    for (unsigned seed = 1; seed <= 20; ++seed) {
      Arena round(seed);
      round.configureMatch(1, 3, 0, -1);
      sides.insert(round.doors.front().trigger > round.doors.front().cell ? 1 : -1);
      gateSpots.insert(round.doors.front().cell);
      for (const auto &d : round.doors) {
        const auto mirror = [](int c) {
          return (Height - 1 - c / Width) * Width + Width - 1 - c % Width;
        };
        const bool mirrored =
            std::any_of(round.doors.begin(), round.doors.end(), [&](const Door &e) {
              return e.cell == mirror(d.cell) && e.trigger == mirror(d.trigger);
            });
        check(mirrored, "Gate sides mirror across the arena");
      }
    }
    check(sides.size() == 2, "Gates open from either side across rounds");
    check(gateSpots.size() >= 3, "Gate positions change from round to round");
  }
  for (int map = 0; map < 2; ++map) {
    Arena maze(42, map);
    maze.configureMatch(1, 3, 0, -1);
    check(maze.doors.size() == 8, "Every Wildgrove layout has eight one-way gates");
    for (const auto &d : maze.doors) {
      check(maze.tile(d.cell % Width, d.cell / Width) == Solid, "Temple doors start closed");
      check(maze.tile(d.trigger % Width, d.trigger / Width) == Floor,
            "Every door trigger is walkable floor");
    }
    check(!maze.spikes.empty(), "Every Wildgrove layout has spike traps");
    // With every door open, all four spawns connect (crates can be blasted).
    for (const auto &d : maze.doors)
      maze.grid[d.cell / Width][d.cell % Width] = Floor;
    std::array<bool, Width * Height> seen{};
    std::vector<int> queue{int(maze.players[0].y) * Width + int(maze.players[0].x)};
    seen[queue[0]] = true;
    for (std::size_t i = 0; i < queue.size(); ++i)
      for (int d = 0; d < 4; ++d) {
        const int x = queue[i] % Width + (d == 1) - (d == 3),
                  y = queue[i] / Width + (d == 2) - (d == 0);
        const Tile t = maze.tile(x, y);
        if ((t == Floor || t == Fragile) && !seen[y * Width + x]) {
          seen[y * Width + x] = true;
          queue.push_back(y * Width + x);
        }
      }
    for (const auto &p : maze.players)
      check(seen[int(p.y) * Width + int(p.x)], "Every Wildgrove spawn connects through the maze");
    check(maze.tile(7, 6) == Floor && maze.tile(7, 5) == Floor && maze.tile(7, 7) == Floor,
          "Temple interior and north/south entrances are walkable");
  }
  {
    Arena trap;
    trap.configureMatch(1, 3, 0, -1);
    const auto &spike = trap.spikes.front();
    const int x = spike.cell % Width, y = spike.cell / Width;
    trap.time = 5 - spike.offset; // Start of a cycle: spikes are down.
    check(trap.spikeState(spike) == SpikeState::Down, "Spikes start their cycle lowered");
    trap.players[0].x = x;
    trap.players[0].y = y;
    trap.tick(.01, false);
    check(trap.players[0].alive, "Lowered spikes are safe to cross");
    trap.time = 5 - spike.offset + 3.3;
    check(trap.spikeState(spike) == SpikeState::Rising && trap.spikeWindow(spike)[0] > 0 &&
              trap.spikeWindow(spike)[0] < 1,
          "Rising spikes warn players and bots before they strike");
    trap.time = 5 - spike.offset + 4.25;
    trap.tick(.01, false);
    check(!trap.players[0].alive, "Raised spikes eliminate a player on their tile");
  }
  Arena hidden;
  hidden.configureMatch(1, 3, 0, -1);
  hidden.players[1].x = 7;
  hidden.players[1].y = 6;
  check(!hidden.observed(0, 7, 6) && hidden.observed(0, 4, 6) && hidden.observed(-1, 7, 6),
        "Players, bombs and fire inside the temple are hidden from bots");
  Arena uneven;
  uneven.configureMatch(2, 15, 0, -1);
  bool staggered = false;
  for (const auto &a : uneven.hazardCells)
    for (const auto &b : uneven.hazardCells)
      if ((uneven.avalancheDirection % 2 ? a.cell % Width == b.cell % Width
                                         : a.cell / Width == b.cell / Width) &&
          std::abs(a.at - b.at) > .1)
        staggered = true;
  check(staggered, "Avalanche has staggered lanes rather than a straight front");
  {
    Arena flood;
    flood.configureMatch(1, 3, 0, -1);
    check(flood.floodFront(7, 6) == false, "No flood warning long before the hazard");
    flood.time = HazardStart - 1;
    check(flood.floodFront(7, 6) && flood.json().find("\"warnings\":[]") != std::string::npos,
          "The temple hides the next flood cells before it floods");
    flood.bombs = {{77, 1, 7, 6, 3, 1000}};
    flood.tick(1.1, false);
    check(flood.tile(7, 6) == Hazard && flood.bombs.empty(),
          "Poison water fills the temple when the hazard starts and defuses bombs in it");
    flood.tick(14, false);
    check(flood.tile(7, 4) == Hazard, "Poison water pours out of the temple entrances");
    for (const auto &d : flood.doors)
      check(flood.tile(d.cell % Width, d.cell / Width) == Solid,
            "Closed gates hold the flood back");
    flood.tick(140 - flood.time, false);
    check(flood.tile(7, 3) == Hazard, "Sealed rooms still flood before the round limit");
  }
  Arena beltArena;
  beltArena.configureMatch(3, 3, 2, -1);
  const int beltRow = beltArena.portals.front()[0] / Width;
  beltArena.players[0].x = 3;
  beltArena.players[0].y = beltRow;
  beltArena.place(0);
  beltArena.players[0].x = 2;
  beltArena.players[0].y = 2;
  beltArena.tick(.66, false);
  check(beltArena.bombs[0].x == 4, "Lab belts carry bombs");
  for (int map = 0; map < 2; ++map) {
    Arena lab(41, map);
    lab.configureMatch(3, 3, 0, -1);
    check(lab.theme == Theme::Lab && lab.tile(Width / 2, Height / 2) == Solid,
          "Lab containment core blocks walking before collapse");
    for (int y = Height / 2 - 1; y <= Height / 2 + 1; ++y)
      for (int x = Width / 2 - 1; x <= Width / 2 + 1; ++x)
        check(lab.tile(x, y) == Solid, "Glass core reserves a three-by-three collision footprint");
    int previous = -1;
    for (const auto &h : lab.hazardCells) {
      const int x = h.cell % Width - Width / 2, y = h.cell / Width - Height / 2;
      // Tiles within one sweep band (24) may come in any order.
      check(x * x + y * y + 24 >= previous, "Lab collapses in increasing distance from its core");
      previous = x * x + y * y;
      check(h.at >= HazardStart && h.at <= RoundLimit,
            "Lab collapse stays within the final minute");
    }
    lab.bombs = {{400, 0, Width / 2, Height / 2, 3, 1000}};
    lab.tick(HazardStart, false);
    for (int y = Height / 2 - 1; y <= Height / 2 + 1; ++y)
      for (int x = Width / 2 - 1; x <= Width / 2 + 1; ++x)
        check(lab.tile(x, y) == Void,
              "Entire Lab core footprint is swallowed at containment failure");
    lab.time = 102;
    lab.tick(.01, false);
    check(lab.tile(Width / 2, Height / 2) == Void && lab.bombs.empty(),
          "Black hole swallows its core tile and bombs on consumed tiles");
    lab.time = RoundLimit - SimulationStep;
    lab.ended = false;
    lab.tick(SimulationStep, false);
    for (const auto &row : lab.grid)
      for (auto tile : row)
        check(tile == Void, "Black hole leaves no safe terrain by the round limit");
    check(lab.conveyors == std::array<int, Width * Height>{},
          "Swallowed conveyors no longer transport objects");
  }
  for (int layout = 0; layout < 2; ++layout) {
    Arena portals(42, layout);
    portals.configureMatch(3, 3, 0, -1);
    check(portals.portals.size() == 2, "Lab has two pairs of edge portals");
    const int border = layout == 1 ? 2 : 1;
    for (const auto &pair : portals.portals)
      check(pair[0] % Width == border && pair[1] % Width == Width - 1 - border,
            "Lab portals replace the border blocks at each belt end");
    for (const auto &pair : portals.portals)
      for (int x = pair[0] % Width; x <= pair[1] % Width; ++x)
        check(portals.tile(x, pair[0] / Width) == Floor &&
                  portals.conveyors[pair[0] / Width * Width + x] != 0,
              "Lab conveyors span the full playable width");
    const auto pair = portals.portals.front();
    const int entry = pair[1], exit = pair[0];
    portals.players[0].x = entry % Width;
    portals.players[0].y = entry / Width;
    portals.tick(.01, false);
    check(std::abs(portals.players[0].x - exit % Width) < .1 &&
              portals.players[0].y == exit / Width,
          "Player enters one portal and exits the opposite side");
    portals.tick(.02, false);
    check(std::abs(portals.players[0].x - exit % Width) < .1,
          "Portal arrival does not immediately bounce back");
    const int inward = exit % Width < Width / 2 ? 1 : -1;
    portals.players[0].x = exit % Width + inward;
    portals.tick(.01, false);
    portals.players[0].x = exit % Width;
    portals.move(0, -inward, 0);
    portals.tick(.01, false);
    portals.move(0, 0, 0);
    check(std::abs(portals.players[0].x - entry % Width) < .1,
          "Portal can be reused after leaving its arrival tile");
    portals.players[0].x = 1;
    portals.players[0].y = 1;
    portals.bombs = {{700, 1, entry % Width, entry / Width, 3, 10}};
    portals.tick(.01, false);
    check(portals.bombs[0].x == exit % Width && portals.bombs[0].owner == 1 &&
              portals.bombs[0].at == 10,
          "Chemical bomb portal preserves its fuse and owner");
    portals.tick(.01, false);
    check(portals.bombs[0].x == exit % Width, "Bomb stays at its exit instead of bouncing back");
    portals.bombs.push_back({701, 0, entry % Width, entry / Width, 3, 11});
    portals.tick(.01, false);
    check(portals.bombs[1].x == entry % Width, "Occupied bomb portal exit does not stack bombs");
    portals.grid[exit / Width][exit % Width] = Void;
    check(portals.portalDestination(entry) == -1, "Collapsed portal endpoint disables the pair");
  }
  for (int layout = 0; layout < 2; ++layout)
    for (int belt = 0; belt < 2; ++belt) {
      Arena loop(51, layout);
      loop.configureMatch(3, 3, 0, -1);
      const auto pair = loop.portals[belt];
      const int d = loop.conveyors[pair[0]], start = d == 1 ? pair[0] : pair[1];
      loop.bombs = {{801, 0, start % Width, start / Width, 3, 1000}};
      int wraps = 0, last = loop.bombs[0].x;
      for (int i = 0; i < 100; ++i) {
        loop.tick(.65, false);
        check(loop.bombs.size() == 1, "Conveyor loop retains its item");
        const auto &b = loop.bombs[0];
        check(b.x != last,
              "Unobstructed conveyor items never stall or reverse at their exit portal");
        if (d == 1 ? b.x < last : b.x > last)
          ++wraps;
        check(b.owner == 0 && b.id == 801 && b.at == 1000,
              "Repeated portal trips preserve item identity and fuse");
        last = b.x;
      }
      check(wraps >= 4, "Items complete repeated full conveyor loops in both directions");
    }
  {
    Arena line(52, 0);
    line.configureMatch(3, 3, 0, -1);
    line.bombs = {{900, 0, 3, 4, 3, 1000}, {901, 1, 4, 4, 3, 1000}, {902, 0, 5, 4, 3, 1000}};
    line.tick(.65, false);
    check(line.bombs[0].x == 4 && line.bombs[1].x == 5 && line.bombs[2].x == 6,
          "Conveyor queues move together regardless of bomb identity");
    line.players[0].x = 7;
    line.players[0].y = 4;
    line.nextConveyorAt = line.time + .01;
    line.tick(.01, false);
    check(line.bombs[2].x == 7 && line.players[0].x > 7.5 && !line.bombs[2].passable[0],
          "A conveyor flask carries a player ahead without granting passability");
    const int bombX = line.bombs[2].x;
    line.move(0, -1, 0);
    line.tick(.1, false);
    check(line.players[0].x > bombX + .5 && line.bombs[2].x == bombX,
          "Players cannot walk through or push a conveyor bomb");
    line.move(0, 0, 0);
    line.players[0].x = 9;
    line.players[0].y = 4;
    line.grid[4][10] = Solid;
    line.bombs = {{903, 0, 8, 4, 3, 1000}};
    line.tick(.65, false);
    check(line.bombs[0].x == 8 && line.players[0].x < 9.5,
          "A flask cannot push a player through a wall");
    Arena arrival(55, 0);
    arrival.configureMatch(3, 3, 0, -1);
    arrival.players[0].x = 3;
    arrival.players[0].y = 3.9;
    arrival.tick(.1, false);
    check(arrival.players[0].y == 4 && arrival.players[0].x > 3.1,
          "Released vertical arrival is aligned and carried without horizontal input");
    Arena off(54, 0);
    off.configureMatch(3, 3, 0, -1);
    off.players[0].x = 7;
    off.players[0].y = 3.6;
    off.grid[3][7] = Floor;
    off.bombs = {{904, 1, 6, 4, 3, 1000}};
    off.tick(.65, false);
    check(off.players[0].x == 7 && off.players[0].y == 3.6,
          "A conveyor bomb cannot carry or push a player outside its lane");
    Arena full(53, 0);
    full.configureMatch(3, 3, 0, -1);
    const int first = full.portals.front()[0] % Width, last = full.portals.front()[1] % Width;
    for (int x = first; x <= last; ++x)
      full.bombs.push_back({1000 + x, 0, x, 4, 3, 1000});
    full.tick(.65, false);
    for (const auto &b : full.bombs)
      check(b.x == (b.id - 1000 == last ? first : b.id - 1000 + 1),
            "Fully occupied conveyor loops rotate without deadlock");
  }
  // Classic: walls drop in a spiral from a corner and crush anyone beneath.
  {
    Arena classic;
    classic.configureMatch(int(Theme::Classic), 3, 0, -1);
    check(classic.doors.empty() && classic.spikes.empty() &&
              classic.conveyors == decltype(classic.conveyors){},
          "Classic has only solid and breakable blocks");
    const auto first = classic.hazardCells.front(), second = classic.hazardCells[1];
    check(first.at > HazardStart && second.at > first.at &&
              std::abs(first.cell % Width - second.cell % Width) +
                      std::abs(first.cell / Width - second.cell / Width) ==
                  1,
          "Classic walls fall one at a time along the spiral");
    const int x = first.cell % Width, y = first.cell / Width;
    classic.grid[y][x] = Floor;
    classic.players[0].x = x;
    classic.players[0].y = y;
    classic.time = first.at - .005;
    classic.tick(.01, false);
    check(classic.tile(x, y) == Solid && !classic.players[0].alive,
          "A falling wall crushes the player beneath it");
  }
  // Sandbox: solo play, live edits and a movable clock.
  {
    Arena box;
    check(box.configureSandbox(int(Theme::Classic)) && box.sandbox && box.participating[0] &&
              !box.participating[1],
          "Sandbox starts with the human alone");
    for (int i = 0; i < 8; ++i) {
      box.adjustPower(0, Speed, 1);
      box.adjustPower(0, Range, 1);
      box.adjustPower(0, Capacity, 1);
    }
    check(box.players[0].speed == 10 && box.players[0].range == 6 && box.players[0].capacity == 3,
          "Sandbox upgrades stop at the power-up limits");
    box.adjustPower(0, Range, -9);
    check(box.players[0].range == 2, "Sandbox upgrades go back down to the start");
    check(box.setTile(2, 1, Solid) && box.tile(2, 1) == Solid && !box.setTile(-1, 0, Floor),
          "Sandbox edits tiles inside the arena");
    check(box.setBot(2, true) && box.players[2].alive && box.botControlled[2],
          "Sandbox adds a bot in its corner");
    box.setBot(2, false);
    box.place(0);
    const double left = box.bombs[0].at - box.time;
    box.jumpTo(HazardStart - 10);
    check(std::abs(box.time - (HazardStart - 10)) < 1e-9 &&
              std::abs(box.bombs[0].at - box.time - left) < 1e-9,
          "Jumping the clock keeps a bomb's remaining fuse");
    box.invincible[0] = true;
    box.tick(Fuse + .1, false);
    check(box.players[0].alive, "An invincible sandbox player survives their own bomb");
    box.tick(1, false); // Let the fire burn out.
    box.invincible[0] = false;
    box.place(0);
    box.tick(Fuse + .1, false);
    check(!box.players[0].alive && !box.ended, "Sandbox rounds do not end");
    box.tick(SandboxRespawn + .1, false);
    check(box.players[0].alive && box.players[0].x == 2 && box.players[0].range == 2,
          "The eliminated respawn in their corner with their upgrades");
  }
  // Lab: a rider between centres can still leave the belt at the next opening.
  {
    Arena lab(5, 0);
    lab.configureMatch(int(Theme::Lab), 15, 0, -1);
    lab.botControlled.fill(false);
    const int row = 4;
    check(lab.conveyors[row * Width + 4] != 0, "Lab layout has a belt on row 4");
    for (int x = 1; x < Width - 1; ++x)
      lab.grid[row - 1][x] = x == 5 ? Floor : Solid;
    lab.players[0].x = 4.385;
    lab.players[0].y = row;
    for (int i = 0; i < 90; ++i) {
      lab.move(0, 0, -1);
      lab.tick(SimulationStep, false);
    }
    check(lab.players[0].x == 5 && lab.players[0].y < row,
          "Pressing up on a belt walks to the open junction ahead and off the belt");
  }
  // Dunes: the giant worm eats the arena chunk by chunk.
  {
    Arena dunes;
    dunes.configureMatch(int(Theme::Desert), 3, 0, -1);
    const double bite = dunes.hazardCells.front().at;
    int size = 0;
    for (const auto &h : dunes.hazardCells)
      size += std::abs(h.at - bite) < 1e-9;
    check(size >= 2 && size <= 16 && dunes.hazardCells.back().at <= RoundLimit + 1e-9,
          "The giant worm bites chunks and finishes by the round limit");
    const int first = dunes.hazardCells.front().cell;
    dunes.time = bite - .005;
    dunes.tick(.01, false);
    check(dunes.tile(first % Width, first / Width) == Void, "A bitten chunk becomes a sand pit");
  }
  // Dunes: a blast summons a worm about once in three blasts; it crosses three tiles
  // through the blast centre after tunnelling in from the edge.
  const auto dunesBlast = [&](unsigned seed, Arena &dunes) {
    dunes = Arena(seed);
    dunes.configureMatch(int(Theme::Desert), 3, 0, -1);
    empty(dunes);
    dunes.players[0].x = dunes.players[0].y = 5;
    dunes.players[1].x = dunes.players[1].y = 11;
    dunes.place(0);
    dunes.players[0].x = dunes.players[0].y = 11;
    dunes.tick(Fuse + .01, false);
    return !dunes.worms.empty();
  };
  {
    Arena dunes;
    int summoned = 0;
    unsigned seed = 0;
    for (unsigned s = 1; s <= 400; ++s)
      if (dunesBlast(s, dunes) && ++summoned && !seed)
        seed = s;
    check(summoned >= 102 && summoned <= 162, "About one third of Dunes blasts summon a worm");
    dunesBlast(seed, dunes);
    check(dunes.worms.size() == 1 && dunes.worms[0].cells[1] == 5 + 5 * Width &&
              dunes.worms[0].at - dunes.worms[0].born >= WormDelay - 1e-9,
          "A worm crosses the blast centre after tunnelling in");
    const auto worm = dunes.worms[0];
    const int last = worm.cells[2];
    dunes.grid[last / Width][last % Width] = Fragile;
    dunes.tick(worm.at - .02 - dunes.time, false); // The blast has burned out.
    check(dunes.fire.empty() && dunes.players[1].alive, "The worm surfaces after the fire");
    dunes.players[1].x = worm.cells[1] % Width;
    dunes.players[1].y = worm.cells[1] / Width;
    // Arrive after the head has passed: the body still takes the player.
    dunes.tick(worm.at + 2.5 * WormStep - dunes.time, false);
    check(!dunes.players[1].alive && dunes.players[1].eliminatedBy == 0 &&
              dunes.players[0].eliminations == 1,
          "The worm swallows a player and credits the bomb's owner");
    dunes.tick(WormStep, false);
    check(dunes.tile(last % Width, last / Width) == Floor, "The worm bursts a jar on its path");
    check(!dunes.worms.empty(), "The surfaced body is still deadly behind the head");
    dunes.tick(worm.window(2)[1] - dunes.time + .01, false);
    check(dunes.worms.empty(), "The worm dives once its tail has left the last tile");
  }
  {
    // A portal set inside the map (Small layout) has empty space behind it:
    // pushing outward goes through the portal and never into the void.
    Arena edge(42, 1);
    edge.configureMatch(3, 3, 0, -1);
    edge.botControlled.fill(false);
    const auto pair = edge.portals.front();
    edge.players[0].x = pair[1] % Width;
    edge.players[0].y = pair[1] / Width;
    edge.playerPortalExit[0] = pair[1]; // as if it had just come out here
    edge.move(0, 1, 0);
    edge.tick(.2, false);
    check(edge.players[0].alive && edge.players[0].x < Width / 2,
          "Walking outward on a portal goes through it instead of into the void");
    for (int i = 0; i < 4; ++i) {
      edge.players[0].x = pair[0] % Width;
      edge.players[0].y = pair[0] / Width;
      edge.bombs.push_back({900 + i, 1, pair[1] % Width, pair[1] / Width, 1, edge.time + 10});
      edge.move(0, -1, 0); // destination blocked by a flask: stay at the edge
      edge.tick(.2, false);
      check(edge.players[0].alive && edge.players[0].x >= pair[0] % Width,
            "A blocked portal holds the player at its edge");
      edge.bombs.clear();
    }
  }
  {
    // The temple hides its interior from outside, but not from someone inside.
    Arena temple;
    temple.configureMatch(1, 3, 0, -1);
    temple.players[1].x = 7;
    temple.players[1].y = 6;
    check(temple.observed(1, 7, 5) && !temple.observed(0, 7, 5),
          "Players inside the temple see its interior; players outside do not");
  }
  {
    // Bots do not camp before the hazard: after standing still a while they move.
    Arena idle(42, 0, MaxBotSkill);
    empty(idle);
    idle.botControlled.fill(false);
    idle.botControlled[1] = true;
    idle.players[1].idleFor = IdleLimit;
    const double x = idle.players[1].x, y = idle.players[1].y;
    idle.tick(1, true);
    check(std::hypot(idle.players[1].x - x, idle.players[1].y - y) > .5,
          "A bot that has idled for the limit sets off somewhere");
  }
  std::cout << "C++ engine checks passed\n";
}
