# Engineering review

This review describes the current engine, browser UI, LAN host, tests, and
performance measurements. It reflects a local prototype; it is not a claim that
every gameplay defect has been found.

## Architecture

The C++ engine owns all game state. The browser sends input and draws
snapshots; the LAN host runs the same engine natively and is authoritative for
every connected client.

| Module | Responsibility |
| --- | --- |
| `arena.cpp` | Fixed-step loop, movement, bombs, explosions, eliminations, victory |
| `maps.cpp` | Map mechanisms: temple doors, spikes and flood, ice shells and cracks, conveyors, portals, final hazards |
| `layout.cpp` | Round reset, mirrored layouts, hazard schedules |
| `bots.cpp` | Danger estimation, observations, rule and neural bot control |
| `state_json.cpp` | Snapshot format shared by WebAssembly and LAN clients |

Map mechanisms are private `Arena` member functions called from `Arena::step`,
so adding a map means adding its mechanisms to `maps.cpp` and its schedule to
`layout.cpp`, without touching the shared combat rules. The split was verified
by running seeded bot matches on all four maps, three layouts, and both match
modes before and after the change: every recorded snapshot was identical.

## Rendering

- Simulation runs at a fixed 120 Hz; rendering interpolates at the display rate.
- Terrain is cached in one floor canvas and one block canvas per row. Every
  object is depth-sorted by its ground row, so southern objects cover northern
  ones, while row caches keep that ordering cheap.
- Terrain changes (crates, gates, ice cracks, collapses, Lab warnings) repaint
  only the changed cells' neighborhoods, falling back to a full redraw for
  large changes such as a new round. A browser test compares the incremental
  result with a full redraw on every map. Complex hole outlines can differ by
  faint edge smoothing (observed: about a hundred pixels, at most 16/255);
  missing or stale terrain fails the test.
- All artwork is vector-drawn; there are no bitmap theme assets.

## Performance

Measured with `node tests/performance.mjs` in headless Chrome 129 at 1200 × 940,
device pixel ratio 1, on an otherwise idle desktop:

| Measurement | Median | p95 | p99 | Max |
| --- | ---: | ---: | ---: | ---: |
| Real browser frames, active Volcano match | 2.7 ms | 5.8 ms | 8.2 ms | 13.6 ms |
| 90 Hz frames, Volcano opening | 1.8 ms | 3.6 ms | 4.8 ms | 13.9 ms |
| 90 Hz frames, Lab black-hole collapse | 1.2 ms | 3.0 ms | 4.9 ms | 6.4 ms |
| One 120 Hz simulation step | 0.1 ms | 0.4 ms | 0.7 ms | 9.8 ms |

The 90 Hz budget is 11.1 ms. Before incremental terrain updates, the Lab
collapse peaked at 29 ms whenever tiles were warned or consumed.

These numbers cover JavaScript, WebAssembly, and canvas command submission, not
GPU completion. They are desktop measurements; sustained 90 FPS on Android still
needs a device test. The performance test previously never left the lobby and
rendered frames without yielding to the browser, which produced false
130–200 ms spikes; both problems are fixed. Background load, such as bot
training, makes the results unreliable.

## Testing

- Native engine tests, also run with AddressSanitizer and UndefinedBehaviorSanitizer.
- Browser tests: gameplay and HUD, map mechanics and visuals, menus, lobby rules,
  two-browser LAN play, plus Python tests for the LAN protocol and UDP discovery.
- Visual regressions for depth ordering, portal masking, the core's orbit, and
  terrain cache equivalence use pixel checks rather than screenshots alone.

## Known limitations

- Bots: the shipped bots are rule-based with a small validated neural policy.
  Direct-control neural bots trained by self-play did not become competitive:
  the best checkpoint won 5 of 384 benchmark rounds against ordinary bots. See
  [bot training](../tools/bot-training/README.md).
- LAN: one room per host, 20 Hz snapshots, no client prediction or reconnection
  into a running match, and no authentication beyond same-network access.
- Mobile: a web-app manifest and icon are included, and the game pauses when the
  page is hidden, but no Android or iOS package has been built yet.
- Performance on phones is unmeasured.
