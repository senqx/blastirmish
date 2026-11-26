# Offline neural bot training

This tool is separate from the shipped Blastirmish game. It reuses the C++
engine for headless rounds; no trainer, genetic algorithm, filesystem I/O, or
thread-pool dependencies are linked into WebAssembly.

## Status

Training is paused. The game ships the hybrid policy described below, which is
validated and installed in `src/bots/trained.hpp`. The later direct-control
experiments (five button outputs, topology mutation, self-play) never reached
useful strength. Measured on 384 benchmark rounds against three ordinary bots:

| Checkpoint | Wins | Suicides | Avg. time alive | Bombs per round |
| --- | ---: | ---: | ---: | ---: |
| Bomb-exposure penalty, 5 minutes | 5 | 133 | 17.0 s | 0.10 |
| Plus bombing-inactivity penalty, 5 minutes | 0 | 269 | 10.5 s | 0.51 |
| Final two-hour score-selected run | 1 | 253 | 8.0 s | 0.01 |

Reward changes traded survival against activity rather than producing bots that
both bomb and escape. Self-play comparisons among related mutations also did not
predict strength against ordinary bots. A future attempt should start from a
controller that already escapes reliably (for example, keeping the C++ escape
check as a safety layer) and evaluate candidates against a fixed opponent pool.

The sections below document the trainer modes and each experiment in order.
Reports written before generated reward settings may list stale weights.

## Policy

The runtime policy has 24 inputs, 16 tanh hidden neurons, and two linear
outputs with residual input connections: 482 float32 weights (1,928 bytes).
It scores reachable tactical destinations and supplies a bomb-placement logit.
C++ pathfinding, predicted chain reactions, lane movement, and a proposed-bomb
escape check remain the foundations. This is a hybrid neural bot, rather than
an end-to-end agent learning basic collision from scratch.

Observations include path distance, useful power-ups, crate and enemy firing
lines, local exits, abilities, bomb capacity, match phase, and announced floor
warnings. The network does not see the unannounced future collapse order.

## Evolution and evaluation

A rule-derived residual policy seeds the initial population; hidden weights
start randomized. Evolution selects elites, crosses hidden neurons, and mutates
network weights. Candidates play balanced rounds on Big, Small, and Open,
rotating through all four player seats. Opponents include two rule bots and an
archived neural policy. The archive keeps up to twelve validated champions.

Selection rounds vary their seeds each generation. Recurring validation uses
a separate seed domain, and the final test uses a third domain excluded from
selection and validation. Fitness primarily rewards round wins, with small
placement/survival rewards and limited credit for a surviving draw. This is
an experiment in playing strength, not proof of strength against human players.

Every ten generations, validation compares the current champion and three
new finalists on 96 rounds and atomically saves the chosen champion. Final
evaluation compares the evolved champion, rule baseline, bootstrap, and
three difficulty exports on 384 rounds per policy. Easy and Normal retain
the evolved network blended with their gentler seed policies; runtime reaction
intervals also differ. Their relative strength needs player testing.

A final model is eligible for promotion only if its reward is no worse than
the hard bootstrap and its win count is no worse than the hard rule baseline.
These thresholds are empirical gates, not statistical confidence guarantees.
The supervisor then builds and runs native and sanitizer checks before
publishing inference-only weights locally. Failure retains the rule fallback.

## Build and run

```sh
cmake -S . -B build-training -DCMAKE_BUILD_TYPE=Release -DBLASTIRMISH_BUILD_TRAINER=ON
cmake --build build-training -j2
build-training/bot_trainer --benchmark --workers 8 --games 12 --output build-training/benchmark
python3 tools/bot-training/run.py --deadline 2026-11-25T03:11:00Z --workers 8
```

Run the supervisor in a persistent terminal/session. It does not require
network access or credentials. The deadline includes a five-minute reserve
for final evaluation and checks; evolution completes whole generations.

The 2026-11-24 run writes to `build-training/voncano-10h/`:

- `status.json`: heartbeat, stage, deadline, and final report.
- `training.log`: validation progress and completion.
- `generations.csv`: selection metrics for each generation.
- `champion.policy` and `generation-*.policy`: atomic checkpoints.
- `report.json`: final held-out comparison.

Final policy files and report are copied to `models/volcano-v1/`. Successful
promotion updates `src/bots/trained.hpp` for native builds and
`src/ui/models/trained.json` plus its served copy for browser inference. The
browser loads a versioned export on refresh and rejects non-finite weights,
incorrect architecture, and incompatible versions. There is no GitHub
publication or Android packaging in this workflow.

Checkpoints contain weights, not full population/RNG state. They preserve the
best validated policy, but do not support bit-for-bit continuation of a run.

## Current direct-control self-play

The installed game still uses the validated hybrid model described above.
The newer direct-control models are offline experiments and are not installed
automatically. The earlier ordinary-opponent calibration did not meet its
Medium/Hard targets; self-play now runs at the user's request despite that result.

Each worker simulates **one four-player FFA round**, not a full match or an
aggregate of multiple rounds. All four policies are mutations of the same
baseline. Layouts rotate between generations. The best policy across the
parallel rounds becomes the next baseline, even when every round is a draw.
An actual round win has priority over any reward score. Otherwise selection
uses highest score, then victory timing credit, then longest survival as a tie
breaker. Survival never converts an in-game draw into a win: the one-second
draw window remains unchanged.

The score gives +100 for winning and up to +40 for winning quickly, +1 for a
successful bomb placement, +2 per destroyed crate, +1 per useful power-up,
+20 per opponent elimination, and -100 for suicide. Non-winning rounds earn
+0.2 per second alive (up to +32); eliminated players earn no post-death credit.
Victories keep the fast-win bonus instead of the survival bonus, so slower wins
are not favored. Every round with zero successful bomb placements incurs -20.
One successful placement removes that penalty; there is no per-second idle tax.
Failed placement attempts
earn nothing. Previous movement, missed-upgrade and trap penalties do not apply
in this experiment. Native checks cover reward ratios, win priority, all-draw
score selection and survival ties.

The engine records bomb placement, crate destruction, upgrades, elimination
time and causal kill credit. Chain reactions retain the initiating player's
credit across multiple bombs, while independently expired fuses retain their
own credit. Overlapping fire uses deterministic ignition/root/bomb ordering;
it does not use the last writer. Bomb ownership and causal killer are recorded
separately. Lava falls count as self-elimination. Future bomb manipulation can
supply mover metadata; kick/push mechanics are not implemented yet.

Run from a checkpoint in a persistent session:

```sh
build-training/bot_trainer --self-play --resume checkpoint.policy --seconds 1800 --workers 8 --output build-training/selfplay-run
```

Worker count is configurable independently of diagnostic sample sizes. Diagnostic
work is divided into complete 12-round blocks to balance layouts and seats.

Every five minutes, ordinary-opponent diagnostic rounds report wins and reward
counters. Final evaluation uses 384 rounds. Those measurements do not select
the self-play baseline. Winner replacement can regress or cycle; its progress
must be evaluated independently. Checkpoints, CSV and final reports are saved
without installing the experimental model.

## Five direct button outputs and topology mutations

UP, DOWN, LEFT, RIGHT and BOMB are sampled independently from five sigmoid
probabilities at the normal reaction interval. Opposing inputs cancel, and
movement plus Bomb can occur together. The controller uses the human move/place
API, bypassing route search, retreat heuristics and safe-bomb gating. The engine
still enforces collision, lanes, capacity, fuse and elimination rules.

There are 1,839 fixed observations: original tactical features, nine channels
for each of 195 tiles, seven features per player, and 32 local directional
features. They include terrain, bombs and fuses, fire, announced collapse
warnings, player positions and upgrades. Unannounced future collapse is hidden.
Mutations change weights, add/remove connections and add/remove hidden neurons,
with at most 24 hidden neurons and 64 incoming edges per node. Only sparse
connections execute at inference time.

TOPOLOGY_V2 stores five outputs and the control mode. Legacy two-score graphs
load with remapped hidden connections. Teacher imitation warm-started the
movement outputs while preserving existing hidden features; this does not
preserve the hybrid controller's playing strength automatically.

## Movement-first control preparation

`--prepare-controls` rebuilds the five direct outputs by imitating the installed
hybrid Hard teacher. It first trains the four movement outputs for six epochs,
then freezes them and trains BOMB for six epochs. Successful bomb examples are
weighted by the negative/positive sample ratio, capped at 30, because the bomb
capacity and fuse produce many negative examples. This increases bombing
exploration through the learned probabilities; no runtime button override is
introduced. The existing hidden topology is retained when resuming a checkpoint.

```sh
build-training/bot_trainer --prepare-controls --resume checkpoint.policy --output build-training/prepared-controls
```

Preparation writes a checkpoint and a 96-round before/after diagnostic report
with movement distance, bombs and crates. It does not install models or start
a long evolution run. More bombing is not evidence of safe escape or stronger
combat; suicide counts and held-out wins still need evaluation.

## Eight-hour self-play run — 2026-11-26

Artifacts: `build-training/selfplay-8h-2026-11-26/`.
Training uses 12 workers, four FFA rounds per candidate group with rotated
seats, an unchanged incumbent and three mutated copies. No ordinary bot or
teacher participates in training. Ordinary opponents are used only for
384-round benchmarks every 30 minutes and the final benchmark. These results
never select the baseline. Benchmark model snapshots are retained.

Every active weight and bias can mutate; connections and hidden neurons can
be added or removed. Limits remain 24 hidden neurons and 64 incoming edges
per node. The five button outputs and input dimensions remain fixed.
The initial policy retains previous prepared controls with stronger starting
connections for local hazards and bombing restraint; those connections can
also evolve. This is a promising seed, not a proven strong policy.

`status.json` reports self-play progress each minute; `progress.csv` records
benchmarks; `champion.policy` is saved every 50 generations. The original
playable checkpoint and installed game policies remain unchanged.

## Incumbent protection

Every self-play group includes an exact, unmutated copy of the current baseline.
A mutation must outperform that incumbent in the same four-round group before
it can be proposed for promotion. The proposal then plays twelve fresh self-play
rounds covering all three layouts and four seat rotations. It replaces the
baseline only if it again scores strictly better than the incumbent; ties and
failed confirmations preserve the existing baseline. Ordinary-bot benchmarks
remain diagnostic only. This reduces regressions on sampled self-play games;
it does not guarantee strength against all opponents.

## Productive and safe promotion experiment — 2026-11-26

The next Volcano-only self-play experiment keeps all existing reward weights,
controls and topology limits. Promotion now also requires at least one destroyed
crate, no decrease in total crate destruction, and no increase in suicides versus
the incumbent on the same batch. Both selection and fresh confirmation apply
this gate. These are sampled requirements, not a guarantee of safe play.

Three children use conservative, 4x and 12x mutation scales. The broad child also
mutates the BOMB output bias to explore suppressed bombing probabilities. No
buttons are forced and no ordinary bot participates in training. One unchanged
incumbent remains in each group. This may reduce promotions or stall if no child
can safely break crates; status and benchmarks must determine whether it helps.


## General death penalty

Direct-control training additionally deducts 20 points for elimination before
20 simulated game seconds, or 10 points for elimination at or after 20 seconds.
The general penalty applies to all deaths and accumulates with the existing
100-point suicide penalty. Survival credit still stops at elimination; living
winners receive no death penalty. This change applies to future training runs
and does not alter the installed game policy or previous benchmark reports.

Survival credit is now 0.2 points per simulated second (up to 32 points in a
160-second round). Historical reports retain their original reward settings.

The fast-win bonus is now 40 × (seconds remaining / 160), in addition to
100 points for a win. Its maximum exceeds the 32-point full-round survival
credit. Actual win count remains the first selection criterion.


## Adaptive mutation experiment

Mutation standard deviation starts at 0.6, with children at 0.5x, 1x and 1.5x.
Confirmed promotions reduce it by 1%; improvements on a frozen starting-model
reference reduce it by a further 10%. The lower bound is 0.04. Every 60 wall-clock
seconds, 48 fixed self-play reference rounds cover three layouts and four seats.
After 120 seconds without reference improvement, the scale doubles to at least
0.6, capped at 1.2. A 75% reference win rate suppresses reheating while sustained.
These thresholds are experiment settings, not established optimal values.

The frozen reference contains neural bots only; it never selects a replacement.
It controls exploration and prevents frequent promotions among changing opponents
from being mistaken for steady improvement. Final ordinary-opponent evaluation
remains separate. `adaptive.csv` logs scale, reheats, reference wins, reward and
suicides. Existing reward weights, productive/safe promotion checks, topology
limits and the exact incumbent are retained. Model installation is manual.


## Score-first self-play selection

Self-play now ranks candidates by total reward first. Wins are represented by
the win and speed rewards; they do not override a higher total score. Equal
scores use wins, victory timing and survival as tie breakers. Hard crate-count
and suicide-count promotion gates are disabled in this mode: their rewards and
penalties already contribute to score. The exact incumbent, same-round group
comparison and fresh confirmation remain. Adaptive reference improvement uses
the same score-first comparison. Ordinary win-rate benchmarks stay diagnostic.
Older hybrid-training selection and previous experiment reports are unchanged.

## Imminent bomb exposure shaping

Offline scoring deducts 2 points per simulated second in a bomb's actual blast
path during the interval from 2 to 1 seconds before its fuse expires, then 12
points per second in the final second. The range and first blocking solid/crate
are respected. All bomb owners count. The earliest threatening fuse determines
exposure; overlapping bombs do not multiply it. This uses current geometry and
fuses, not a forecast of future movement, destroyed crates or chain reactions.

The trainer integrates time-window overlap in its 0.05-second simulation batches.
A full two-second exposure costs 14 points. Dead players receive no subsequent
exposure credit or penalty. The penalty contributes to score-first selection,
fresh confirmation, frozen-reference probes and ordinary-bot diagnostics.
It changes offline fitness only; the game has no automatic escape or forced
controls. Existing rewards and death/suicide penalties remain unchanged.


Exposure penalties now apply in discrete 0.5-second units: 2 points per warning
unit and 12 points per urgent unit. Each player accumulates time separately for
the two bands throughout the round; leaving danger does not reset partial units.
A full two-second warning/urgent window costs 28 points. Simulation batch size
does not change accumulation. Earlier reports retain the old per-second rates.


## Repeated bomb inactivity

The existing 20-point end-of-round zero-bomb penalty remains. Offline training
also deducts 1 point per simulated second after 20 seconds without a successful
placement. The timer starts at round start and resets only when the engine's
successful-placement counter increases. Failed placement attempts do not reset
it, and no penalty accrues after elimination. A single early placement therefore
does not exempt a bot from later inactivity. Other rewards remain unchanged.

Benchmark reports now include mean_alive_seconds across all evaluated model
rounds. Eliminated players use the engine elimination timestamp; surviving
players use the round end time. CSV and console output include this metric.
