# Engine and browser review

This review covers the C++ arena, C ABI, JavaScript bridge, input, rendering,
build script, and existing tests. It is an assessment of a local prototype,
not a claim that every possible gameplay defect has been eliminated.

## Changes

- Keep simulation at a fixed 120 Hz and interpolate rendering at the display's
  refresh rate. Batch simulation steps into one browser snapshot per rendered
  frame; movement input does not serialize the arena.
- Share the step duration through engine metadata. Preserve the previous
  position of the last integration step for interpolation, even when a frame
  requires several simulation steps.
- Cache terrain in an opaque canvas. Repaint only on a terrain revision or a
  new arena. Draw hazards, characters, bombs, and effects separately.
- Update HUD text and player rows only when their displayed values change.
  Clear touch input and accumulated time when starting a round.
- Use numeric cell identifiers for fire across the engine/browser boundary.
- Build a threat map once per bot search, including chain detonations and
  announced map hazards. Use a bounded array for the breadth-first queue.
- Check fire only in cells overlapped by a player, instead of scanning every
  burning tile for every player. Prevent collection of pickups in active fire.
- Reject invalid winners before indexing the score array. Serialize numbers
  with a consistent locale and enough precision for movement and timing.
- Replace the perimeter collapse with three map layouts and warning schedules.
  Foundry locks crusher lanes; Caldera floods from four vents; Reactor pulses
  in batches of six tiles. Each consumes every inner tile by 160 seconds.

## Checks

Native tests cover grid-lane motion, forgiving turns, blocked connections,
bomb obstruction, chain reactions, power-ups, one-second victory confirmation,
match scoring, bot movement and opening survival, safe bomb refusal, seeded
replay within one engine build, invalid input, map rotation, warning onset, and
complete hazard coverage at the deadline for all three themes.

Browser checks cover the WASM integration, movement release, actual bot motion,
bombs, pause, phone layout, and runtime exceptions. ASan/UBSan checks cover the
native scenarios. `tests/performance.mjs` measures simulation plus snapshot
work, actual browser frame callback work, and 900 synthetic frames spaced at
90 Hz. CPU throttling is available as the third command-line argument.

Measurements include JavaScript, WASM, and canvas command submission. They do
not include all GPU compositing/display costs or prove sustained performance on
an Android device. The headless test display is 60 Hz. The target budget is
11.11 ms per frame; actual 90 Hz playback still needs a 90 Hz device check.

## Measured results

Single-run samples in headless Chrome at a 390 by 844 viewport (DPR 1):

| Work | Initial build | Optimized build | Optimized, 4× CPU throttle |
| --- | ---: | ---: | ---: |
| Actual frame callback median | 2.2 ms | 0.6 ms | 1.5 ms |
| Actual frame callback p95 | 3.4 ms | 1.0 ms | 4.5 ms |
| Actual frame callback maximum | 5.9 ms | 8.0 ms | 30.4 ms |
| Synthetic 90 Hz frame p95 | Not measured | 0.3 ms | 1.5 ms |
| Synthetic 90 Hz frame maximum | Not measured | 7.9 ms | 18.1 ms |

The ordinary and synthetic p95 measurements fit within the 11.11 ms budget.
The throttled run had occasional over-budget frames, so these results do not
justify promising an unbroken 90 FPS on every phone. The frame tests include
900 synthetic samples and roughly 360 live samples; they cover short randomized
rounds rather than identical seeded scenarios. GPU completion is unmeasured.
The compiled WASM engine is approximately 100 KB before transfer compression.

Raw reports are in `build-browser/performance-before.json`,
`performance-after.json`, and `performance-throttled.json`. These are local
build artifacts, not release assets.

## Bot architecture and ML assessment

Bots currently use rules and breadth-first search, not ML. Path searches span
at most 165 cells. They seek refuge from threats and only place bombs when a
route reaches a tile outside the predicted blasts. This is a baseline opponent;
it does not yet plan coordinated traps or reliably optimize a multi-step chase.

A small learned policy is plausible without adding a large runtime. For example,
128 inputs, a 32-unit hidden layer, and six outputs require 4,326 parameters:
about 17 KB of float32 weights and about 4,300 multiply-adds per decision.
Three bots making ten decisions per second would require roughly 130,000
multiply-adds per second. These are architectural estimates, not measurements
of a trained model or evidence of its skill.

Controls being simple does not make training tactics simple. Delayed bomb
rewards, chain reactions, three opponents, destructible terrain, and map hazards
make exploration difficult. A training-time claim would require an experiment.

Recommended experiment after mechanics stabilize:

1. Keep C++ lane steering and hazard-aware escape search as the safety layer.
2. Train a small policy offline to choose strategic goals and bomb timing.
3. Export weights and evaluate the network directly in C++; no Python or large
   inference library on the player's device.
4. Compare against the rule bot on held-out maps and seeds: win rate, survival,
   successful traps, illegal actions, inference p95, and file size.
5. Ship it only if it improves play quality within the measured device budget.
   Difficulty and readable behavior matter more than maximum win rate.

No model has been trained or added in this revision.

## Remaining limits

The browser bridge owns one C++ arena, so multiple JavaScript Arena objects do
not represent independent games. Online synchronization, teams, physics tools,
and persistent progression remain outside this prototype. The map hazards are
first gameplay prototypes: warning durations, obstacle density, and crusher
presentation need playtesting. Cached terrain is drawn at the same 900 by 660
resolution as before; export art and high-DPI presentation are separate work.

## Volcanic visual pass

Characters, flame paths, pressure rings, and crate fragments are vector shapes;
a small radial-light canvas is generated once and reused for fire. Terrain
remains cached. Transient effects are bounded by the arena cell count and are
cleared between rounds. Crate fragments are triggered by observed fragile-to-floor
transitions; the C++ simulation remains authoritative for damage and terrain.

The visual-pass browser run measured 0.9 ms median and 1.8 ms p95 frame work,
with a 12.3 ms maximum. The synthetic 90 Hz pass measured 0.8 ms p95 and an
11.8 ms maximum. These are short randomized-run measurements with the same
limitations described above. Raw results: `build-browser/performance-visuals.json`.

## Movement and lava-pit refinement

Removed player collision and player occupancy restrictions in bot routes;
terrain and bomb collisions remain. Native tests exercise coincident positions
and two players crossing. Character gait, directional lean, and stopping settle
are presentation-only. Pit rims and the lava base are cached with terrain; only
a small ripple is redrawn. Hazard schedules are unchanged, but their warnings
now crack the floor and unsafe cells expose subterranean lava. Pit deaths sink
into the opening rather than using the explosion pop effect.

## Mobile game interface

Replaced the page/sidebar layout with a viewport-sized game shell, compact
round scores, persistent attribute levels and available bomb count, touch
controls, and pause/resume/restart menus. Browser checks now verify actual
portrait/landscape element bounds in addition to scroll width. Floor cracks
render below fire. Native tests verify blast propagation and chain reactions
over holes; solid walls and fragile crates retain their blocking rules.

## Connected fracture refinement

Hazards now start from random exposed-floor origins and grow through neighboring
ground in a randomized frontier. Separate fractures may meet; isolated ground
gets a new origin when necessary. Map-specific batch sizes and warning durations
remain, and complete coverage by 160 seconds is preserved. Solid supports join
only the final collapse and never display crack warnings. Crates also hide
warnings until exposed floor exists. Both JSON output and rendering enforce
the floor-only rule. Shared edge endpoints connect adjacent crack segments.

Ground transitions produce short-lived, clipped stone fragments that descend
into the lava. Characters are reduced to helmeted heads with directional tilt
and bounce. Tests verify seed variation, warning exclusion on solids/crates,
full hazard coverage, and actual bot movement observed over multiple steps.

## Merged openings

Restored the earlier individual branched crack silhouette while keeping random
hazard growth. Shared edges of neighboring holes omit their stone rims and
continue the lava surface. Only exposed boundaries retain the stone lip and
shaded inner rock face. Hole artwork remains cached; animated ripples use the
same neighbor mask. Miner heads retain their simple directional bounce and
receive a small proportion/lamp/expression refinement. A browser-rendered
close-up is saved as `build-browser/holes-and-miners.png` for visual review.

## Shared underground lava

Lava is now one animated arena-sized surface behind the cached terrain. Holes
cut transparent windows into that terrain; outer stone rims and shaded inner
walls stay above the lava. Currents and drifting bubbles use arena coordinates,
so neighboring openings reveal continuous motion without per-tile seams. The
terrain cache is rebuilt only when its revision changes, and lava animation
work is bounded by arena size. Fire and falling debris remain above the pits.
The browser close-up checks transparent openings and opaque stone walls.

## View angle and collapse cue

Pit edges now have a shallow, uniform inset matching the arena's overhead view.
Miner silhouettes use one rounded helmet/head outline with inset details. The
clock counts down to the engine's hazard start, then to its round limit, with
a changing phase label, color, and remaining-time bar. Crossing the hazard
start shows a three-second warning and a brief decaying arena shake; reduced
motion disables the shake. Pause freezes these effects and new rounds reset
them. Browser checks cover the phase transition, reset, and mobile placement.

## Recessed lava and movement friction

A narrow rock recess, warm inner edge, and cached translucent edge shadows
separate the floor from the continuous lava. Lava colors are darker so the
surface reads below the play area, while retaining the shallow overhead view.
C++ movement now integrates linear deceleration after input release, using
the last actual lane direction. Base-speed stopping takes 45ms (about 0.14
tile); active input still responds immediately. Arena coastDuration controls
slipperiness for future maps. Collision stops stored momentum, and bots keep
their target-distance clamp. Native tests verify brief coasting, eventual
rest, and a longer slippery setting; sanitizer and browser checks passed.

## Connected pit contours

Replaced per-cell pit artwork with cached contours of the full hole union.
Rounded outer and concave corners, separate diagonal contacts, and floor
islands are handled by boundary loops. Transparent openings and concentric
stone, recessed rock, and shadow layers share those paths, preserving a
consistent overhead view. Lava uses slowly drifting molten pools and ripples
instead of parallel stripes. The browser art test covers irregular connected
openings, a floor island, and seamless interiors; captures are saved as
`build-browser/irregular-holes.png` and `build-browser/holes-and-miners.png`.

## Block-independent collapse and shallow viewing angle

All inner terrain participates in randomized fracture growth, including solid
supports and crates. Their ground can collapse during the main hazard instead
of solid supports waiting until the final deadline. Covered ground warnings
are included in snapshots. Rendering caches floor and blocks separately,
drawing warning cracks between them so block faces hide the cracks below.
When ground collapses its covering block is removed. Native regression tests
verify warnings and collapse under both solid and fragile blocks.

The connected pit's recessed rock and shadow layers have a small downward
offset relative to the stone lip, matching the blocks' shallow viewing angle
while retaining rounded boundaries, floor islands, and continuous lava.

## Island arena, bombs, and mobile controls

Outer map tiles are lava holes; walking off the floor is lethal. Bot path
search remains confined to playable inner cells. Hole lip highlights are
muted. Bomb vector art includes a casing, collar, lit fuse, and brief
placement pop while preserving the owner-colored timer ring and number.
Miner helmets have only tiny detail changes.

HUD cards use chunky borders, level badges, and consistent spacing. A captured
pointer joystick replaces the D-pad, with a dead zone and dominant-axis lane
direction, plus a separate bomb button. Release, cancellation, pause, and
focus loss reset the stick; engine friction handles the short coast. Keyboard
controls remain available. Browser tests use touch events to verify motion
and release, and check portrait/landscape HUD placement. Native tests cover
the lethal lava border and solid obstacle collision independently.

## Expanded island and stronger collapse warnings

Playable ground is 13 columns by 11 rows (engine grid 15 by 13 with its
lethal lava ring). Rendering adds a second decorative lava ring and uses a
17 by 15 tile viewport. Spawn rows, collapse coverage, terrain caches, and
effect placement follow the larger map. Lava falls use center occupancy;
exactly half occupancy favors neighboring safe ground. Fire retains body
overlap collision. Tests cover edge contact, halfway occupancy, and crossing
the boundary. Crack warnings have three stages: hairline, branching, then
wider glowing fractures with slight tremble and stone chips. Progress uses
each map's warning duration. Browser checks validate dimensions and layouts.

## Mine materials and collectible toy style

Terrain art now uses rounded basalt supports with copper inclusions and
reinforced timber supply crates with readable plank, brace, and strap details.
Both share restrained upper highlights and shallow lower faces. Miner heads
retain their rounded silhouette and directional bounce, with a subtle outline,
helmet sheen, and cheek details suggesting small collectible figures. These
are cosmetic only. Terrain remains revision-cached and character art is
vector-based. Crate fragments use the matching timber palette. The browser
review sheet is saved as `build-browser/materials-and-toys.png`.

## Finer lava and miner accessories

Molten pools now have roughly half-sized radii and denser placement over the
shared arena surface. Forehead lamps are larger, with inset lenses; a small
pickaxe is tucked behind the head in front/side views and visible on the back
when facing away. Accessories are cosmetic and do not alter collision or
abilities. Browser gameplay and mobile checks passed.

## Full-tile collapse debris

Collapse records retain the previous tile material. Four substantial chipped
slab pieces and six smaller fragments replace the small uniform debris.
Pieces accelerate, rotate, shrink, and fade over 0.95 seconds; a restrained
lava ripple and flecks mark impact. Solid blocks use heavier rock chunks,
crates use timber/strap details, and bare floor uses stone slabs. Effects stay
clipped to their tile opening, with a fixed fragment count per active event.
Browser snapshots cover all three materials at successive animation ages in
`build-browser/collapse-debris.png`.

## Cooling stone, molten crust, and splash landings

Expired fire leaves a cosmetic three-second scorch/heat trace on surviving
floor; repeated blasts refresh it and collapse removes it. The trace is drawn
below crack warnings, blocks, fire, and characters. Crates now have wooden
corner rails with only small fasteners, and matching collapse fragments.
Shared lava has floating dark crust, luminous seams, bubbling, and short
splash bursts. Miner falls last about a second, sinking into their death tile
before a splash; larger collapse debris uses the same splash renderer.
Effects remain bounded vector shapes and do not alter gameplay. Browser
art captures include `lava-and-cooling.png` and `miner-lava-splash.png`.

## Thin cooling lines and exposed-edge collapse

Cooling traces now use a narrow warm line with restrained surrounding glow,
rather than a filled heated patch. Collapse order is sampled with weight
1 + 8 * exposedSides², updating exposed sides after each planned collapse.
This strongly favors existing lava boundaries and increasingly unsupported
ground, while preserving occasional interior fractures. The order remains
seeded, precomputed per round, and covers every inner tile by 160 seconds.
Regression tests across 128 seeds verify strong edge preference and nonzero
interior starts; existing deterministic replay and deadline checks pass.

## Connected cooling trails and victory celebration

Active fire records its neighboring blast cells, preserving horizontal and
vertical arms when it becomes a cooling trace. Lines meet at tile boundaries,
including turns and crosses. Wooden crates use a simpler three-plank framed
design with one diagonal brace. Final crack stages deepen without positional
jitter. A confirmed round winner displays happy eyes and three grounded hops
before the result panel appears after 1.8 seconds; draws use a shorter pause.
Reduced-motion preferences suppress hops while preserving the celebration
pause. Tests check joined trace pixels and delayed result-panel timing.

## Symmetric starting maps

Every map theme generates one quadrant and mirrors it across both axes,
including random crates, solid supports, and the lava border. This shared
generation rule applies to all current themes and must be preserved for
future layouts. Tests cover all three map types over 64 seeds each, including
safe spawn tiles. Edge-biased hazard collapse remains randomized during play.
Cooling lines are slightly thicker (1.6px hot core, 3.5px warm glow).

## Floating lava elimination markers

A miner's pickaxe emerges after the sinking animation and remains at the
death tile for the rest of the round. A small ripple, gentle bob/rotation,
and owner-colored grip identify the marker. If a previously marked floor
tile later collapses, its X marker becomes a floating tool. Markers render
below fire and foreground effects and clear with the next round. Browser
review captures the persistent marker in `build-browser/floating-pickaxe.png`.

## Floor depth and maintenance review

Floor tiles now use a subtle three-pixel lower face, a restrained upper edge,
and sparse stone details, matching the blocks' shallow viewing direction.
Terrain is still cached by revision. Removed obsolete D-pad rules and mutable
terrain drawing context, combined duplicate terrain-change scans, centralized
grid dimensions and viewport padding, and formatted the UI modules. Blast
rendering accepts grid width explicitly. Player draw-order comparison now
handles equal IDs consistently, and the local-player marker follows victory
hops. Updated README descriptions to match current behavior.

The review preserves C++ ownership of gameplay and the separate presentation
layer. Native and browser regression checks pass; device performance remains
a measurement requirement, rather than a guaranteed 90 FPS claim.

Latest desktop browser profile (`performance-floor-review.json`): live frame
work median 1.8ms, p95 4.3ms, maximum 15ms. Synthetic 90Hz frame work p95
4.3ms with a 225ms maximum including round resets and cache rebuilding.
These measurements support ordinary frame work within the 11.1ms target but
do not guarantee spike-free 90 FPS, GPU/display performance, or phone behavior.

## More visible floor-slab depth

Floor art now has a faceted top, a visible ten-pixel front face, a darker
right side, and defined upper edges, matching the blocks' shallow angle.
Heat trails use a 2.8px hot core, 5px warm glow, and 7px cooling scorch.
These are cached terrain/vector presentation changes only.

## Walkable floor versus solid obstacles

Walkable slabs use a dark deep-rock palette with restrained edge contrast.
Solid basalt blocks retain a brighter blue-gray face and a higher top with a
deeper side and ore inclusions. Material, height, and detail now distinguish
obstacles from traversable floor without changing collision or map layouts.

## Final crack stage on raised slabs

The final warning stage is compressed vertically to follow the shallow floor
view and clipped to the slab's top face. Its major split continues down the
visible front face, while earlier stages remain unchanged. A close-up of
crack stages is saved as `build-browser/crack-stages.png`.

## Stronger solid-block readability

Solid blocks now have a slightly higher blue-gray top, stronger upper-edge
highlight, deep side shading, and larger copper inclusions. These cues make
obstacles stand out against deep-rock floor slabs at phone scale. Gameplay
and collision remain unchanged.

## Matching obstacle heights and volcanic setting

Crate top faces now match the raised solid-block height, with a deeper timber
front face. Cooling traces use straight continuous runs and single curved
turns, avoiding tangent discontinuities exposed by thicker strokes. Core
color cools continuously rather than switching abruptly. Decorative SVG
crater rock, fissures, and stones extend outside the board into the stage.
The stage clips scenery to the viewport; the canvas retains its rounded
outline, and HUD/controls remain above the scenery. No collision changes.

## Organic trails and crater outline

Heat traces use gentle cubic bends with aligned tangents at tile boundaries,
preserving clean joins and restrained thickness. Exterior scenery adds
branching molten fissures, erosion marks, rocks, and mineral flecks. Rounded
canvas corners soften the visible outer lava lake while retaining the lethal
grid border and fully visible playable floor. No terrain cells are removed.

## Floating lamp visibility

The lava elimination marker now pairs the pickaxe with a small floating
forehead lamp, an owner-colored casing accent, and restrained warm glow.
Both bob gently above a shared ripple and persist for the round, improving
visibility without a flashing or oversized marker. Browser checks passed.

## Coordinated crater shoreline and active lava

The canvas lake clipping and layered SVG crater lip now share one rounded
shoreline. A larger exterior volcano encloses the lava and arena, with room
around the board for its rocky rim. All playable floor remains visible.

Shared underground lava has varied crust drift, local warmth changes, and
more bubble sites with staggered growth, pauses, and splash bursts. Animation
remains deterministic and bounded, without per-frame randomness or blur.
Connected cooling trails remain unchanged.

Browser/WASM checks passed, including the coordinated shoreline, mobile
layout, lava elimination markers, and round celebration. The updated desktop
profile (`performance-active-lava.json`) measured live frame work median
2.3ms, p95 5.4ms, maximum 18.8ms. Synthetic 90Hz work measured p95 11.7ms
and maximum 194.4ms, including resets/cache rebuilding. The desktop display
runs at 60Hz; these results do not establish sustained 90FPS on phones.

## Arena size and scenery overlap

Removed the extra 92% width / 90% height limits introduced for the larger
crater. The arena again uses its full available layout space. Scenery can
extend beyond the stage behind the HUD; clipping happens at the screen edge
instead of cutting the volcano at the stage boundary. HUD layers stay above
the rock while the playable floor remains clear. Portrait and landscape
screenshots were reviewed and browser/WASM checks passed.

## Main menu, clock, and lava marker bundle

Blastirmish is the game title. The main menu offers three existing
layouts, rotation, active play against bots, and disabled multiplayer. A fixed
map is selected through the C++ constructor and persists across rounds; invalid
IDs fall back to rotation. Pause and result menus provide a return to the main
menu. The clock is independently centered with a vector cartoon alarm icon.
The short hazard warning occupies the score strip instead of the playable
arena. Floating lamp and pickaxe share one motion and a visible cord.

Native engine, sanitizer, and browser/WASM checks passed, including fixed-map
persistence, menu selection, and portrait/landscape clock layout.

## Voncano baseline and fixed layouts

The first arena is now Voncano. Arena identity and layout are separate snapshot
fields. Big (13 × 11), Small (9 × 7), and Open (13 × 11 with fewer obstacles)
replace the former named map rotation. Small uses a centered island with inset
corner spawns. All three retain one collapse hazard: 100-second trigger,
two-second tile warning, edge-biased destruction, and no floor by 160 seconds.
Layout stays fixed for the full match, including the default and invalid-ID
fallback to Big; only symmetric randomized crate placement refreshes.

The arena baseline is documented in `docs/arenas/voncano.md`. Native and
sanitizer checks passed for layout persistence, symmetry, spawn safety, and
hazard coverage. Browser/WASM checks passed for Small's footprint and spawns,
returning to the menu, Open selection, bots, and mobile layouts.

## Separate offline neural evolution

Added a native-only, opt-in trainer and a runtime-only 24–16–2 residual neural
policy (482 float32 weights, 1,928 bytes per model). Evolution, file I/O,
checkpointing, thread pools, and evaluation are confined to `tools/bot-training`.
The network chooses tactical destinations and bomb timing; C++ handles safe
pathfinding, predicted chain reactions, lane movement, and escape validation.
Observations exclude the hidden future collapse schedule.

Training uses 48 candidates and eight workers, varied seeds across all three
layouts, rotated seats, rule opponents, and archived neural champions. Atomic
checkpoints are saved every ten generations. Selection, recurring validation,
and final held-out evaluation use separate seed domains. Easy and Normal
exports blend the evolved policy with gentler seed policies; their playing
strength needs evaluation and human testing rather than generation labels.

A supervisor caps the run at the user’s ten-hour deadline and reserves time
for final evaluation plus native/sanitizer checks. The served model is promoted
only after the empirical baseline gate and those checks pass. Successful
exports can load on refresh through a version/shape/finite-weight checked WASM
interface. Otherwise the current rule-based bots remain available.

Preflight: native, sanitizer, and browser/WASM checks passed, including neural
model rejection/loading, equal starting abilities, and difficulty selection.
The smoke experiment completed and its weak model was correctly withheld.
Headless benchmark: 96 rounds in 0.816 seconds on eight workers (approximately
118 rounds/second for that workload). An early checkpoint’s 3,600 browser
simulation steps had a measured 5.1ms maximum during concurrent training; timer
resolution rounded most samples to zero. This is not a sustained 90FPS claim.
The long run’s results are pending in `build-training/voncano-10h/status.json`.

## Completed first Voncano training run

The offline run finished after 4,443 generations and 2,730,048 training rounds
(35,175 seconds including final evaluation). On 384 held-out rounds per policy:
Easy won 103 (26.8%), Normal 111 (28.9%), and evolved Hard 130 (33.9%). The
hard rule baseline won 76 (19.8%); the unevolved hard neural seed won 83 (21.6%).
This comparison is against the defined rule/archive test opponents, not humans.
Easy and Normal have close measured win rates and still need playtesting.

Overnight installation was withheld because LeakSanitizer cannot operate under
the sandbox's ptrace environment. It passed outside that sandbox on recovery;
native and browser checks also passed. The validated model header and browser
exports are installed, and the browser reports neuralBots=true. Training remains
separate from runtime. Models and evaluation report are in models/voncano-v1.

Desktop browser profile with trained bots: simulation median 0.1ms, p95 0.3ms,
maximum 12.4ms; live frame work p95 4.5ms, maximum 19.6ms. Synthetic 90Hz frame
work p95 12ms and maximum 201ms, including resets/cache rebuilds. This does not
establish sustained 90FPS on a phone.

## Ordinary-opponent calibration and accelerated simulation

The next training phase uses one neural candidate against three Normal rule
bots, balanced across layouts and starting seats. Medium's target is at least
50% held-out wins; Hard's gate requires winning every held-out round. These
targets are not yet met. Self-play remains disabled until both gates pass.
Rewards prioritize wins and penalize death, with smaller terms for eliminations,
useful upgrades, missed safe upgrades, trapping, and wasteful movement.

Neural controllers now support waiting, short goal commitment, and an explicit
reverse penalty applied after neural scoring. Training telemetry records fire
kill attribution; overlapping fire uses the last recorded owner as an estimate.

The shaped-reward benchmark simulated 96 rounds and 10,715.3 game seconds in
0.548241 wall seconds on eight workers (175.105 rounds/second). The aggregate
simulation rate was about 19,545 times real time, or 2,443 times per worker for
this workload. Each game still uses the engine's fixed 120 Hz steps, without
rendering or sleeps. A native test verifies that ten-step batches reproduce
single-step positions, time, and survival. Native and sanitizer tests passed.
The ordinary-only training pass runs separately and does not install models
automatically; its final held-out results are required before promotion.

## Direct-control reward and attribution revision

Current experimental self-play uses one FFA round per parallel group and five
independent human-equivalent buttons. Round wins are primary; draws choose
highest reward score, with survival breaking ties. There is no match scoring.
Bomb/crate/upgrade/kill rewards are 1/2/1/20, with suicide -100. Chain reaction
credit now follows the initiator, retaining separate lethal-bomb ownership.
Overlapping contributions use deterministic attribution. The previous
last-owner attribution and movement/trap penalties described above are superseded
for this experiment. New models remain separate from installed game models.
