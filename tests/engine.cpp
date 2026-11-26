#include "arena.hpp"
#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <iostream>
#include <limits>
using namespace skirmish;
void check(bool value, const char *why) {
  if (!value) {
    std::cerr << why << '\n';
    std::exit(1);
  }
}
void empty(Arena &a) {
  for (int y = 1; y < Height - 1; ++y)
    for (int x = 1; x < Width - 1; ++x)
      if (a.grid[y][x] != Solid)
        a.grid[y][x] = Floor;
}
int main() {
  BotPolicy linear;
  BotPolicy::Observation observation{};
  observation[2] = .5f;
  const int firstOutput = BotPolicy::Hidden * (BotPolicy::Inputs + 1);
  linear.weights[firstOutput] = 1;
  linear.weights[firstOutput + 1 + BotPolicy::Hidden + 2] = 4;
  check(std::abs(linear.evaluate(observation)[0] - 3) < 1e-6,
        "Neural inference applies residual inputs and biases");
  linear.weights[0] = std::numeric_limits<float>::quiet_NaN();
  check(!linear.valid(), "Non-finite model weights are rejected");
  Arena observationArena;
  const auto observedBefore = observationArena.botObservation(1, 13, 1, 0);
  std::reverse(observationArena.hazardCells.begin(), observationArena.hazardCells.end());
  check(observedBefore == observationArena.botObservation(1, 13, 1, 0),
        "Bot observations do not expose unannounced collapse order");
  Arena contextArena;
  contextArena.place(0);
  auto context = contextArena.botContext(0);
  const int bombAt = 24 + (Width + 1) * 9;
  check(context[bombAt + 1] == 1 && context[bombAt + 2] == 1 && context[bombAt + 3] == .5f,
        "Full observations contain bomb location, fuse, and blast range");
  check(context[24 + (Width + 2) * 9 + 7] == 0,
        "Full observations hide unannounced collapse warnings");
  BotTopology sparse;
  sparse.nodes[24].active = true;
  sparse.nodes[24].count = 1;
  sparse.nodes[24].edges[0] = {bombAt + 2, 2};
  check(sparse.valid() && sparse.evaluate(observation, context.data())[0] == 2,
        "Sparse network reads global observations");
  sparse.nodes[0].active = true;
  sparse.nodes[0].count = 1;
  sparse.nodes[0].edges[0] = {BotTopology::Inputs, 1};
  check(!sparse.valid(), "Sparse topology rejects self-connections and cycles");
  BotPolicy buttons;
  buttons.topology = std::make_shared<BotTopology>();
  buttons.topology->directControls = true;
  for (int output = 0; output < 5; ++output) {
    auto &node = buttons.topology->nodes[BotTopology::Hidden + output];
    node.active = true;
    node.bias = output == 2 ? -100.f : 100.f;
  }
  Arena controlArena;
  empty(controlArena);
  controlArena.botControlled.fill(false);
  controlArena.botControlled[0] = true;
  controlArena.botPolicies[0] = &buttons;
  controlArena.players[0].nextThink = 0;
  controlArena.tick(.1, true);
  check(controlArena.players[0].x > 1 && controlArena.players[0].y == 1,
        "Direct controls cancel opposing vertical keys while moving right");
  check(!controlArena.bombs.empty(), "Direct Bomb control places without a target or escape gate");
  for (int output = 0; output < 5; ++output)
    buttons.topology->nodes[BotTopology::Hidden + output].bias = 100;
  controlArena.players[0].nextThink = 0;
  controlArena.bots();
  check(controlArena.players[0].inputX == 0 && controlArena.players[0].inputY == 0,
        "Pressing all movement buttons cancels both axes as human input does");
  for (int map = 0; map < 3; ++map) {
    Arena selected(42, map);
    for (int round = 0; round < 3; ++round) {
      check(int(selected.layout) == map, "Selected map persists across rounds");
      selected.resetRound();
    }
  }
  Arena invalidMap(42, 99);
  check(invalidMap.layout == Layout::Big, "Invalid layout falls back to Big");
  for (int level = 0; level < 3; ++level) {
    Arena settings(42, 1, level);
    settings.resetRound();
    check(int(settings.difficulty) == level, "Difficulty persists between rounds");
    for (const auto &p : settings.players)
      check(p.speed == 6.25 && p.range == 3 && p.capacity == 1,
            "Difficulty keeps starting abilities equal");
    Arena seeker(42, 0, level);
    for (auto &row : seeker.grid)
      row.fill(Solid);
    for (int y = 1; y < Height - 1; ++y)
      for (int x = 1; x < Width - 1; ++x)
        seeker.grid[y][x] = Floor;
    seeker.botPolicies.fill(nullptr);
    seeker.players[0].alive = false;
    seeker.players[1].x = 3;
    seeker.players[1].y = 3;
    seeker.players[1].nextThink = 0;
    seeker.pickups.push_back({4, 3, Speed});
    seeker.bots();
    check(seeker.players[1].botTargetX == 4 && seeker.players[1].botTargetY == 3,
          "Bots deliberately approach a nearby useful power-up");
    Arena retreat(42, 0, level);
    empty(retreat);
    auto &bot = retreat.players[1];
    bot.x = 3.2;
    bot.y = 3;
    bot.botPreviousCell = 3 + 3 * Width;
    bot.botTargetX = 4;
    bot.botTargetY = 3;
    retreat.grid[3][4] = Void;
    retreat.bots();
    check(bot.botTargetX == 3 && bot.inputX < 0,
          "Bots retreat when their destination collapses mid-step");
  }
  Arena invalidDifficulty(42, 0, 99);
  check(invalidDifficulty.difficulty == Difficulty::Normal,
        "Invalid difficulty falls back to Normal");
  BotPolicy waitPolicy;
  const int direct = BotPolicy::Hidden * (BotPolicy::Inputs + 1) + 1 + BotPolicy::Hidden;
  waitPolicy.weights[direct + 17] = 10;
  Arena deliberateWait(42);
  deliberateWait.botPolicies.fill(nullptr);
  deliberateWait.botPolicies[1] = &waitPolicy;
  deliberateWait.players[1].nextThink = 0;
  deliberateWait.bots();
  check(deliberateWait.players[1].inputX == 0 && deliberateWait.players[1].inputY == 0,
        "Neural bots can deliberately wait at their current tile");
  BotPolicy indifferent;
  Arena noBee(42);
  noBee.botPolicies.fill(nullptr);
  empty(noBee);
  noBee.players[1].x = 4;
  noBee.players[1].y = 3;
  noBee.players[1].nextThink = 0;
  noBee.players[1].botPreviousCell = 3 + 3 * Width;
  noBee.botPolicies[1] = &indifferent;
  noBee.bots();
  check(noBee.players[1].botTargetX != 3 || noBee.players[1].botTargetY != 3,
        "Neural score retains the immediate reversal penalty");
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
  credited.botPolicies.fill(nullptr);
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
  d.fire[Width + 1] = 99;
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
  check(clock.consumed == 0, "Collapse waits until 100 seconds");
  clock.tick(10, false);
  check(clock.consumed > 0, "Hazard starts after its warning");
  check(RoundLimit - HazardStart == 60, "Collapse covers map within another minute");
  std::array<bool, 3> layouts{};
  for (unsigned seed = 1; seed <= 30; ++seed) {
    Arena hazard(seed, seed % 3);
    layouts[int(hazard.layout)] = true;
    check(hazard.hazardCells.size() == (hazard.layout == Layout::Small ? 9 * 7 : 13 * 11),
          "Hazard covers every inner tile");
    check(std::abs(hazard.hazardCells.front().at - hazard.warningDuration() - HazardStart) < 1e-8,
          "First hazard warning starts at 100 seconds");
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
        check(hazard.grid[y][x] == Void, "No playable tile remains at 160 seconds");
    const int layout = int(hazard.layout);
    hazard.resetRound();
    check(int(hazard.layout) == layout, "Rounds retain their selected layout");
  }
  check(layouts[0] && layouts[1] && layouts[2], "All map hazards validated");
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
    const int c = biased.hazardCells.front().cell, x = c % Width, y = c / Width;
    if (x == 1 || x == Width - 2 || y == 1 || y == Height - 2)
      ++edgeStarts;
    else
      ++interiorStarts;
  }
  check(edgeStarts >= 90, "Collapse starts strongly favor exposed island edges");
  check(interiorStarts > 0, "Interior fractures remain possible");
  std::array<bool, 3> symmetricLayouts{};
  for (unsigned seed = 0; seed < 64; seed++) {
    for (int map = 0; map < 3; map++) {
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
  check(symmetricLayouts[0] && symmetricLayouts[1] && symmetricLayouts[2],
        "All map types checked for symmetry");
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
  check(g.players[0].range == 4 && g.players[0].capacity == 2, "Range and capacity");
  for (int n = 0; n < 20; ++n) {
    g.pickups = {{1, 1, Speed}, {1, 1, Range}, {1, 1, Capacity}};
    g.tick(.01, false);
  }
  check(g.players[0].range == 6 && g.players[0].capacity == 3 && g.players[0].speed <= 10,
        "Upgrade caps");
  bool drop = false;
  for (unsigned seed = 0; seed < 40; ++seed) {
    Arena h(seed);
    empty(h);
    h.grid[1][3] = Fragile;
    h.players[0].y = 3;
    h.bombs = {{1, 0, 1, 1, 3, 0}};
    h.tick(.01, false);
    drop = drop || !h.pickups.empty();
  }
  check(drop, "Blocks drop pickups");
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
    edge.grid[1][2] = Void;
    edge.players[0].x = x;
    edge.tick(SimulationStep, false);
    check(edge.players[0].alive == (x <= 1.5), "Lava requires majority tile occupancy");
  }
  Arena dimensions;
  check(Width - 2 == 13 && Height - 2 == 11, "Playable map is 13 columns by 11 rows");
  Arena island;
  check(island.tile(0, 1) == Void && island.tile(14, 9) == Void,
        "Arena is surrounded by lava holes");
  island.move(0, -1, 0);
  island.tick(.2, false);
  check(!island.players[0].alive, "Walking off the island is lethal");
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
  for (int theme = 0; theme < ThemeCount; ++theme)
    for (int layout = 0; layout < 3; ++layout) {
      Arena themed(42, layout, 1);
      check(themed.configureMatch(theme, 15, 14, -1),
            "Every arena and layout accepts a valid room");
      for (int y = 0; y < Height; ++y)
        for (int x = 0; x < Width; ++x)
          check(themed.grid[y][x] == themed.grid[y][Width - 1 - x] &&
                    themed.grid[y][x] == themed.grid[Height - 1 - y][x],
                "All themed layouts are symmetric");
      const int inset = layout == 1 ? 2 : 0;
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
            "Every hazard consumes all safe ground by 160 seconds");
    }
  Arena thorns;
  thorns.configureMatch(1, 3, 2, -1);
  empty(thorns);
  thorns.grid[1][1] = Hazard;
  thorns.players[0].x = 1;
  thorns.players[0].y = 1;
  thorns.tick(.01, false);
  check(!thorns.players[0].alive, "Poison water eliminates a player standing in it");
  thorns.grid[6][5] = Hazard;
  thorns.tick(.01, false);
  check(thorns.tile(5, 6) == Hazard, "Temple doors cannot restore flooded ground");
  for (int theme = 1; theme < 4; ++theme) {
    Arena front;
    front.configureMatch(theme, 15, 14, -1);
    auto priority = [&](int c) {
      int x = c % Width - Width / 2, y = c / Width - Height / 2;
      return theme == 1   ? std::abs(x) + std::abs(y)
             : theme == 2 ? (x * (front.windDirection == 1   ? 1
                                  : front.windDirection == 3 ? -1
                                                             : 0) +
                             y * (front.windDirection == 2   ? 1
                                  : front.windDirection == 0 ? -1
                                                             : 0))
                          : x * x + y * y;
    };
    for (std::size_t i = 1; i < front.hazardCells.size(); ++i)
      check(theme == 2
                ? front.hazardCells[i - 1].at <= front.hazardCells[i].at
                : priority(front.hazardCells[i - 1].cell) <= priority(front.hazardCells[i].cell),
            "Theme fronts spread in their specified pattern");
  }
  Arena windy;
  isolated(windy);
  windy.theme = Theme::Ice;
  windy.windDirection = 1;
  windy.players[0].x = 5;
  windy.players[0].y = 1;
  windy.time = 99;
  check(windy.windStrength() == 0, "Wind waits for hazard start");
  windy.time = 110;
  const double gentle = windy.windStrength();
  windy.time = 145;
  check(windy.windStrength() > gentle * 3,
        "Wind becomes substantially stronger through the hazard phase");
  const double beforeWind = windy.players[0].x;
  windy.tick(.1, false);
  check(windy.players[0].x > beforeWind, "Wind pushes an idle player in the chosen direction");
  windy.players[0].x = 5;
  windy.players[0].y = 2;
  windy.grid[2][6] = Solid;
  windy.tick(.1, false);
  check(windy.players[0].x < 5.75, "Solid blocks shelter players from wind");
  check(windy.json().find("\"wind\":[1,0,") != std::string::npos,
        "Wind direction and strength reach the UI and LAN snapshots");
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
  check(avalanche.hazardCells.front().at == 100 && avalanche.hazardCells.back().at == 160,
        "Avalanche sweeps the full iceberg over one minute");
  avalanche.time = 160 - SimulationStep;
  avalanche.tick(SimulationStep, false);
  check(avalanche.tile(7, 6) == Hazard,
        "Avalanche covers ground with snow instead of destroying it");
  Arena gem;
  isolated(gem);
  gem.theme = Theme::Jungle;
  gem.gemTrial = true;
  gem.time = 100;
  gem.gemCell = Width + 5;
  gem.tick(.01, false);
  check(gem.ended && gem.result.winner == 1, "Opt-in gem collection wins a round");
  Arena noGem;
  isolated(noGem);
  noGem.theme = Theme::Jungle;
  noGem.gemCell = Width + 5;
  noGem.time = 100;
  noGem.tick(.01, false);
  check(!noGem.ended, "Gem victory is disabled in ordinary matches");
  Arena gemTie;
  isolated(gemTie);
  gemTie.theme = Theme::Jungle;
  gemTie.gemTrial = true;
  gemTie.time = 100;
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
  // Wildgrove one-way doors open only for someone on their trigger side.
  {
    Arena maze;
    maze.configureMatch(1, 3, 0, -1);
    const auto stand = [&](int x, int y) {
      maze.grid[y][x] = Floor;
      maze.players[0].x = x;
      maze.players[0].y = y;
      maze.tick(.01, false);
    };
    stand(7, 1);
    check(maze.tile(6, 1) == Solid, "A one-way door stays shut from its far side");
    stand(5, 1);
    check(maze.tile(6, 1) == Floor && maze.tile(8, 1) == Solid,
          "Approaching a one-way door from its trigger side opens only that door");
    stand(1, 1);
    check(maze.tile(6, 1) == Solid, "A one-way door closes once the player moves on");
    stand(4, 6);
    check(maze.tile(5, 6) == Solid, "The temple side exits cannot be opened from outside");
    stand(6, 6);
    check(maze.tile(5, 6) == Floor && maze.tile(9, 6) == Solid,
          "A temple side exit opens for a player inside next to it");
    stand(7, 3);
    check(maze.tile(7, 4) == Floor, "The temple entrance opens from the corridor above it");
    check(maze.json().find("\"doors\":[[") != std::string::npos,
          "Doors and their trigger sides cross the snapshot boundary");
  }
  for (int map = 0; map < 3; ++map) {
    Arena maze(42, map);
    maze.configureMatch(1, 3, 0, -1);
    check(maze.doors.size() == 8, "Every Wildgrove layout has eight one-way doors");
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
    check(trap.spikeState(spike) == SpikeState::Rising && trap.danger(x, y) > 0,
          "Rising spikes warn players and bots before they strike");
    trap.time = 5 - spike.offset + 4.25;
    trap.tick(.01, false);
    check(!trap.players[0].alive, "Raised spikes eliminate a player on their tile");
  }
  Arena hidden;
  hidden.configureMatch(1, 3, 0, -1);
  hidden.players[1].x = 7;
  hidden.players[1].y = 6;
  const auto baseline = hidden.botContext(0);
  hidden.players[1].x = 6;
  hidden.bombs = {{91, 1, 7, 6, 3, hidden.time + Fuse}};
  hidden.fire[6 * Width + 7] = hidden.time + FireDuration;
  check(hidden.botContext(0) == baseline,
        "Neural inputs do not reveal players, bombs or fire inside the temple");
  check(hidden.danger(7, 6, 0) == 0 && hidden.danger(7, 6) > 0,
        "Bot danger prediction cannot see hidden opponent bombs or fire");
  check(hidden.botContext(1)[24 + (6 * Width + 7) * 9 + 1] == 1,
        "Bot remembers its own bomb inside the temple");
  hidden.players[1].x = 4;
  check(hidden.botContext(0) != baseline, "Players become observable after leaving the temple");
  Arena uneven;
  uneven.configureMatch(2, 15, 0, -1);
  bool staggered = false;
  for (const auto &a : uneven.hazardCells)
    for (const auto &b : uneven.hazardCells)
      if ((uneven.windDirection % 2 ? a.cell % Width == b.cell % Width
                                    : a.cell / Width == b.cell / Width) &&
          std::abs(a.at - b.at) > .1)
        staggered = true;
  check(staggered, "Avalanche has staggered lanes rather than a straight front");
  {
    Arena flood;
    flood.configureMatch(1, 3, 0, -1);
    check(flood.floodFront(7, 6) == false, "No flood warning long before 1:40");
    flood.time = 99;
    check(flood.floodFront(7, 6) && flood.json().find("\"warnings\":[[") != std::string::npos,
          "The temple warns before it floods");
    flood.bombs = {{77, 1, 7, 6, 3, 1000}};
    flood.tick(1.1, false);
    check(flood.tile(7, 6) == Hazard && flood.bombs.empty(),
          "Poison water fills the temple at 1:40 and defuses bombs in it");
    flood.tick(10, false);
    check(flood.tile(7, 4) == Solid && flood.tile(7, 3) != Hazard,
          "Closed doors hold the flood back");
    flood.tick(140 - flood.time, false);
    check(flood.tile(7, 3) == Hazard, "Sealed rooms still flood before the round limit");
  }
  Arena beltArena;
  beltArena.configureMatch(3, 3, 2, -1);
  beltArena.players[0].x = 3;
  beltArena.players[0].y = 3;
  beltArena.place(0);
  beltArena.players[0].x = 1;
  beltArena.players[0].y = 1;
  beltArena.tick(.66, false);
  check(beltArena.bombs[0].x == 4, "Lab belts carry bombs");
  for (int map = 0; map < 3; ++map) {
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
      check(x * x + y * y >= previous, "Lab collapses in increasing distance from its core");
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
        check(tile == Void, "Black hole leaves no safe terrain by 160 seconds");
    check(lab.conveyors == std::array<int, Width * Height>{},
          "Swallowed conveyors no longer transport objects");
  }
  for (int layout = 0; layout < 3; ++layout) {
    Arena portals(42, layout);
    portals.configureMatch(3, 3, 0, -1);
    check(portals.portals.size() == 2, "Lab has two pairs of edge portals");
    const int border = layout == 1 ? 2 : 0;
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
  for (int layout = 0; layout < 3; ++layout)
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
    line.bombs = {{900, 0, 3, 3, 3, 1000}, {901, 1, 4, 3, 3, 1000}, {902, 0, 5, 3, 3, 1000}};
    line.tick(.65, false);
    check(line.bombs[0].x == 4 && line.bombs[1].x == 5 && line.bombs[2].x == 6,
          "Conveyor queues move together regardless of bomb identity");
    line.players[0].x = 7;
    line.players[0].y = 3;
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
    line.players[0].y = 3;
    line.grid[3][10] = Solid;
    line.bombs = {{903, 0, 8, 3, 3, 1000}};
    line.tick(.65, false);
    check(line.bombs[0].x == 8 && line.players[0].x < 9.5,
          "A flask cannot push a player through a wall");
    Arena arrival(55, 0);
    arrival.configureMatch(3, 3, 0, -1);
    arrival.players[0].x = 3;
    arrival.players[0].y = 2.9;
    arrival.tick(.1, false);
    check(arrival.players[0].y == 3 && arrival.players[0].x > 3.1,
          "Released vertical arrival is aligned and carried without horizontal input");
    Arena off(54, 0);
    off.configureMatch(3, 3, 0, -1);
    off.players[0].x = 7;
    off.players[0].y = 2.6;
    off.grid[2][7] = Floor;
    off.bombs = {{904, 1, 6, 3, 3, 1000}};
    off.tick(.65, false);
    check(off.players[0].x == 7 && off.players[0].y == 2.6,
          "A conveyor bomb cannot carry or push a player outside its lane");
    Arena full(53, 0);
    full.configureMatch(3, 3, 0, -1);
    for (int x = 0; x < Width; ++x)
      full.bombs.push_back({1000 + x, 0, x, 3, 3, 1000});
    full.tick(.65, false);
    for (const auto &b : full.bombs)
      check(b.x == (b.id - 1000 + 1) % Width,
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
  // Dunes: the sandworm swallows a whole outer line at once.
  {
    Arena dunes;
    dunes.configureMatch(int(Theme::Desert), 3, 0, -1);
    const double strike = dunes.hazardCells.front().at;
    int line = 0;
    for (const auto &h : dunes.hazardCells)
      line += std::abs(h.at - strike) < 1e-9;
    check(line >= Width - 2, "A sandworm strike covers a full outer row");
    dunes.time = strike - .005;
    dunes.tick(.01, false);
    check(dunes.tile(Width / 2, 1) == Void && dunes.tile(Width / 2, 2) != Void,
          "Swallowed sand becomes a pit while the next row stands");
  }
  std::cout << "C++ engine checks passed\n";
}
