# Bot training

The offline trainer tunes the bot brain in `src/bots/brain.hpp`. It reuses the
C++ engine for headless rounds and is never linked into the game.

## How bots work

Safety is handled by rules; strategy is learned.

1. **Threat timing.** For every tile the bot predicts when it becomes lethal:
   visible bombs (including chain reactions), current fire, spike cycles, ice
   about to break, and announced final-hazard tiles. Opponents' bombs are
   noticed after a skill-dependent reaction time. Nothing inside the Wildgrove
   temple, and nothing about the hidden hazard order, is visible.
2. **Safe routes.** A breadth-first search finds every tile the bot can reach
   without being on a tile while it burns, and which of them are safe to wait
   on.
3. **Tactics.** Defence: for the leading destinations the bot checks whether
   an opponent could walk to a spot and bomb it in with no way out (exposure).
   Attack: a bomb is valued by the share of each nearby opponent's safe tiles
   it removes (squeeze) and by opponents it would trap outright.
4. **Learned scoring.** Two small neural heads score each safe destination
   (18 inputs: distance, crates and opponents in blast lines, traps, squeeze,
   exposure, power-ups, room, hazard distance, where the final hazard ends on
   this map, commitment, backtracking, own upgrades, rivals left) and the
   option of bombing now (14 inputs: targets, traps, squeeze, escape slack,
   escapes, chains, bombs active, round phase, own upgrades, rivals left).
   Each head is a linear layer plus 4 tanh hidden neurons: 176 weights in
   total. A bomb is placed only when its score is positive and an escape route
   has been verified.

## Aggression and patience

Two rule settings sit on top of the learned brain (`src/engine/arena.hpp`):

- `DefaultBotAggression` steers destinations toward attacking positions: tiles
  that line up a blast on opponents, trap them, squeeze their escape routes or
  close the distance. Bombing itself stays with the brain; pushing it made bots
  eliminate themselves more without eliminating others more.
- `BotPatience`: a bot that has stayed around one spot (within a tile and a
  half) for this many seconds before the hazard must move at least two tiles
  away. Bots can still wait when there is nowhere safe to go.

Tuned on 1008 rounds, one 110% bot against three 60% bots (`bench
--aggression A --patience P`):

| Setting                            |   Win | Suicides | Eliminations / round | Idle s / round | Bombs / round |
| ---------------------------------- | ----: | -------: | -------------------: | -------------: | ------------: |
| Before (no aggression, 4 s still)  | 58.2% |     4.6% |                 0.79 |            4.1 |           4.8 |
| Aggression 1, patience 4 (default) | 53.9% |     5.5% |                 0.94 |            2.1 |           6.2 |

Idle seconds are time spent around one spot beyond five seconds before the
hazard; most of what remains is on Frostfall, where bots get boxed in by
broken ice.

## Training

`train` runs a mirrored-sampling evolution strategy with centred-rank fitness
and Adam updates, starting from the hand-tuned `StarterBrain`. Every
generation, 24 mirrored pairs of perturbed brains play the same 36 four-player
free-for-all rounds (all six arenas, both layouts, every seat). Opponents
are drawn from the current brain, the starter, and a hall of fame of earlier
brains, so a candidate must beat several styles.

Fitness scores every round as exactly one outcome:

| Outcome                                           | Score |
| ------------------------------------------------- | ----: |
| Win                                               |    +1 |
| Draw (alive at the end, or in the final 1 s wipe) | +0.25 |
| Loss (eliminated by an opponent or the hazard)    |    -1 |
| Suicide (eliminated by the bot itself)            |    -3 |

Preparation before the final hazard earns +0.02 for each of the first six
crates destroyed and +0.05 for each of the first three pickups that improve a
stat. The combined bonus is capped at +0.27 per round. A bot still playing
when the hazard begins loses 0.15 if the planner cannot find a safe route to
a different tile where it could wait. The benchmark reports the number of
survivors checked and how many had a route, alongside average crates and
useful pickups per round.

Time alive adds at most 0.1 to break ties. A bot that fell earlier in a drawn
round lost. Every ten minutes the current brain plays 240 benchmark rounds
against three starter bots; the brain with the best benchmark score is kept.
Reports list win, draw, loss and suicide rates.

```sh
cmake -S . -B build-training -DBLASTIRMISH_BUILD_TRAINER=ON -DCMAKE_BUILD_TYPE=Release
cmake --build build-training --target bot_trainer
build-training/bot_trainer train --out build-training/brain-run --minutes 440 --per-candidate 36
build-training/bot_trainer install --brain build-training/brain-run/best.txt   # writes src/bots/trained_brain.hpp
build-training/bot_trainer bench --games 480              # installed brain vs three starter bots
build-training/bot_trainer calibrate --games 240          # skill table
```

`train` accepts `--resume`, `--threads`, `--pairs` and `--games` (benchmark
size). It writes `progress.csv`, `checkpoint.txt`, `best.txt`, `current.txt`
and `report.json`. One round takes about 0.13 CPU seconds, so a 12-thread
machine plays about 95 rounds per second.

## Genetic algorithm

`evolve` is the alternative optimiser: a population of 48 brains plays the
same rounds each generation; the best 4 survive, the rest are children of
3-way tournament winners with uniform crossover (hidden neurons move as a
unit) and Gaussian mutation, occasionally re-initialising a neuron. Its
fitness rewards an elimination as much as a win and punishes a
self-elimination twice as hard. Dying together in the final wipe-out is a
draw, not a self-elimination.

```sh
build-training/bot_trainer evolve --out build-training/ga-run --minutes 90 --skill 110 --opponent-skill 60
```

First comparison (before the tactics above), both starting from the same
brain, benchmark = one 110% bot against three starter bots at 60%, 240 rounds:

| Optimiser          | Training time | Best benchmark win rate |
| ------------------ | ------------: | ----------------------: |
| Start              |             0 |                   43.3% |
| Evolution strategy |        25 min |                   47.9% |
| Genetic algorithm  |        90 min |                   44.6% |

The genetic algorithm made bots far more aggressive (bombs per round 3.7 ->
~10, eliminations 0.34 -> ~0.6) without more wins: selecting the top genomes
on 36 noisy rounds favours lucky ones. The evolution strategy averages all
candidates into one update, which copes better with that noise. A
same-length comparison is still to be run.

## Current brain (night run, current rules)

An eight-hour evolution-strategy run under the current rules (blast range two,
Dunes worms, defence and squeeze tactics) trained the neural heads at 110%
skill: 188 generations, 32 mirrored pairs, 36 rounds per candidate, half
against starter bots at 60%/100% and half self-play. On 960 fresh rounds of one
110% bot against three starter bots at 60%:

| Brain                               | Win rate | Self-eliminations | Avg. time alive | Eliminations / round |
| ----------------------------------- | -------: | ----------------: | --------------: | -------------------: |
| Previous (hand-set tactics weights) |    50.6% |               177 |         104.8 s |                 0.64 |
| Installed (night run)               |    52.7% |               151 |         110.8 s |                 0.63 |

The gain is modest (about 1.5 standard errors); the brain mostly learned to
survive longer and eliminate itself less. Skill against three 60% bots (240
rounds each, about ±3 points): 0% 17%, 20% 15%, 40% 17%, 60% 20%, 80% 29%,
100% 31%, 110% 26%.

## Results

These results were measured with the earlier starting blast range of three
tiles and before Dunes blast worms; retrain before quoting them for the
current rules.

A 440-minute run completed 1,011 generations (about 1.7 million rounds). The
installed brain against three starter bots, all at 100% skill, 4-player
free-for-all over all arenas:

| Brain                         | Rounds | Win rate | Self-eliminations | Avg. time alive | Bombs / round | Crates / round | Eliminations / round |
| ----------------------------- | -----: | -------: | ----------------: | --------------: | ------------: | -------------: | -------------------: |
| Starter (equal opponents)     |    240 |    13.8% |               123 |          80.4 s |          11.4 |            4.7 |                 0.26 |
| Trained, final held-out test  |    240 |    46.7% |                75 |         112.4 s |           3.4 |            2.0 |                 0.25 |
| Trained, fresh 480-round test |    480 |    43.1% |               168 |         117.2 s |           3.4 |            1.7 |                 0.23 |

Many rounds are draws because the final hazard eventually covers every tile;
four equal bots each win well under 25%. Self-eliminations include falls into
the final hazard. The trained brain bombs less but more deliberately, survives
much longer and wins about three times as often as the starter.

## Skill scale

Skill only changes perception and execution, not the brain. Below 100% the
bot reacts more slowly to new bombs (up to 1.2 s at 0%), thinks less often,
adds noise to its choices, sometimes overlooks chain reactions or bombs without
checking for an escape, waits between its own bombs, and pays less attention to
opponents. 100% has a human-like 0.2 s reaction; 110% removes every handicap.

Win rate of one bot at the given skill against three bots at 60% (240 rounds
each, roughly ±2.5 points):

| Skill    |   0% |   20% |   40% |   60% |   80% |  100% |  110% |
| -------- | ---: | ----: | ----: | ----: | ----: | ----: | ----: |
| Win rate | 9.6% | 12.1% | 10.4% | 15.0% | 22.1% | 22.1% | 27.9% |

These measure bot against bot, not against people; human testing should tune
where Casual, Skilled and Expert sit.

The 1.0.10 preparation trial was benchmarked on the release engine against
three starter bots at 60%, with the evaluated bot at 110%. Both models played
the same 1,008 seeded rounds across six arenas:

| Metric | Shipped brain | Preparation candidate |
| --- | ---: | ---: |
| Win / draw / loss | 53.7 / 13.3 / 33.0% | 53.0 / 15.0 / 32.0% |
| Crates / round | 1.77 | 2.20 |
| Upgrades / round | 1.08 | 1.35 |
| Eliminations / round | 0.94 | 0.89 |
| Suicide rate | 5.5% | 6.6% |
| Escape available at hazard onset | 422 / 439 survivors | 400 / 426 survivors |

Retained the shipped brain. The preparation objective increased resource
collection but did not improve the escape or combat measurements on this set.

The combat preparation experiment mixes self-play against the frozen parent
(50% of selection rounds) with starter opponents at 60% and 100% (25% each).
Both candidate and parent play the same seeds, seats and opponents. Before
the hazard, each crate earns 0.025 points (up to six), each pickup 0.065
(up to three). The trial uses `--elimination-reward 2.5 --suicide-penalty 5`.
Before promoting a mutant, climb also checks fresh rounds against ordinary
bots: eliminations must increase, win rate cannot fall more than 2.5 percentage
points and suicides cannot rise more than 1.5 points. Use the separate bench
schedule before choosing a brain for release.
