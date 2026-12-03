# Blastirmish

Blastirmish is a short four-player arena skirmish. Everyone starts with the same
abilities, places bombs, and tries to outlast both the other players and the
arena itself. A match is first to three round wins, with at most seven rounds.

The project follows the CircuIT Lab structure: an authoritative **C++17 engine**
compiled to WebAssembly, plus a separate browser UI drawn with vector Canvas
graphics. The same engine runs natively as the local-network (LAN) host.

Android: download the signed APK from the [latest release](https://github.com/senqx/blastirmish/releases/latest).

## Playing

New players pick a nickname and see a short tutorial. Reopen **How to play**
from the main menu at any time. **Play** separates two modes:

- **Offline → Play against bots:** opens a ready lobby without hosting a server. Change the lineup, skill, mode or map before starting.
- **Multiplayer · LAN:** **Host a lobby** advertises a room on Android or the LAN launcher. **Join on Wi-Fi** finds rooms on the same network. An empty host lobby can be switched offline. Public guest builds mark ranked matchmaking as **Coming soon**.
- **Sandbox:** play any arena and layout alone to test things. A tools panel
  raises or lowers your upgrades within the power-up limits, jumps the clock
  to 10 seconds before the final hazard or straight to it (every bomb and
  flame keeps its remaining time), restarts the round, adds up to three bots,
  and makes you invincible. **Edit map** pauses the round so you can paint
  floor, crates, walls and holes on the arena; **Clear** removes every inner
  block and **Save**/**Load saved** keep one map per arena and layout on the
  device. Eliminated players respawn in their corner after 1.5 seconds, and
  rounds never end.

There are no accounts; the last nickname is remembered on the device. The lobby
is one fixed screen: the four seats, bot count and skill, and the mode on one
side; a swipeable arena carousel (Classic first and selected by default), the
Big/Small layout choice and **Start match** on the other. A match needs at least
two participants; 2v2 needs exactly two on each side. The lobby leader chooses
the arena and layout, which stay fixed for the whole match.

Every character shares one figure: a round body, spiky hair, tactical
sunglasses and a sly grin. Each arena dresses it differently: a camo combat
helmet (Classic), a miner's lamp helmet and pickaxe (Volcano), an expedition
shirt, cowboy hat and machete (Wildgrove), warm clothes and skis (Frostfall),
a sealed hazard suit (Lab) and a desert cloak (Dunes). The lobby shows the
plain figure in a hoodie.

Sound is synthesised in the browser with the Web Audio API, so the game ships
no audio files. Each arena has its own short music loop (key, tempo, lead
voice and hook) that gets busier when the final hazard starts, plus an arena
hazard stinger and ambience. Effects cover menus, the countdown, bomb
placement, explosions (chains are thinned and panned to where they happen),
crates, power-ups, eliminations and round results. Settings has Music and
Sound sliders; pausing muffles the music, and audio stops while the app is in
the background.

Every round starts with a 3-2-1 countdown. After a round, the result shows
with a "Next round in 5" countdown, and the next round starts on its own. A
finished match offers **Rematch** (same lineup and arena), **Back to lobby**,
and **Main menu**. Over LAN, the host runs both countdowns, and the leader
takes everyone back to the lobby after the match.

Escape and the Android back button pause a match, close pause sub-pages, and
step back through menus. Losing focus or hiding the page pauses offline play,
and the screen stays awake during matches.

Controls: WASD or arrow keys to move, Space to place a bomb, P to pause. Phones
can choose arrows, drag from wherever the thumb lands, or a fixed joystick in Settings. Each uses the same movement speed and a separate bomb button; both work at the same time. Landscape is the main layout: the arena fills the
screen height and the HUD sits in the side columns. Portrait is also supported.

## Rules

- Equal starting abilities: one active bomb, blast range two, same speed.
- Bombs have a 2.5-second fuse; explosions last 0.65 seconds, travel in four
  directions, stop at solid blocks, and break the first crate they reach.
- Chain reactions, self-damage, and traps that outlive their owner all apply.
- Crates have a 30% chance to drop speed, range, or capacity power-ups
  (capped at 10 tiles/second, range six, three bombs). Upgrades reset each round.
- Movement is smooth along grid lanes, with forgiving turns at junctions.
  Players pass through each other.
- Each arena's final hazard starts at 1:20 and leaves no safe ground at 2:20.
- If the last opponents die within one second of each other, the round is a draw.

## Arenas

Six arenas each have Big (11 × 9) and Small (9 × 7) layouts. Pillars are fixed; crates
are placed at random every round and mirror across both axes. Details are in [arena themes](docs/map-themes.md).

| Arena     | Mechanics                                                                                         | Final hazard                                                                       |
| --------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Volcano   | Players stop at exposed lava; a tile collapsing underfoot is lethal                                     | Ground fractures and drops into lava, favoring exposed edges                       |
| Classic   | Only stone pillars and brick blocks                                                               | Walls drop one at a time in a spiral from a random corner and crush anyone beneath |
| Wildgrove | Temple maze with one-way gates (random side each round) and spike traps; the temple hides players | Poison water spreads out of the temple over the floor; closed gates hold it back   |
| Frostfall | Slippery ice, protective ice shell after five seconds still, cracking floor                       | An avalanche from a random, announced direction                                    |
| Lab       | Looping conveyors with edge portals; flasks push players along the belt                           | The core becomes a black hole and swallows the lab                                 |
| Dunes     | Players stop at existing sand pits. Plasma bombs; 33% of blasts summon a sandworm that tunnels in and leaps across three tiles   | A giant worm eats the arena chunk by chunk                                         |

## Build and run

Requirements: CMake 3.16+, a C++17 compiler, Python 3.10+, and Docker (or a
local Emscripten SDK).

```sh
python3 scripts/build_app.py --docker      # WebAssembly engine + dist/app
cmake -S . -B build-native -DCMAKE_BUILD_TYPE=Release
cmake --build build-native -j4             # native tests and LAN engine
python3 scripts/serve_lan.py --port 18810  # game page, LAN rooms, discovery
```

Open http://localhost:18810. Friends on the same network open
`http://<your-local-IP>:18810`. Offline play works from any static server, for
example `python3 -m http.server 8080 --directory dist/app`.

The LAN host serves one room over HTTP and server-sent events. It advertises
lobbies over UDP port 37088, sends snapshots at 20 Hz, and simulates at 120 Hz.
Inputs are tied to guest sessions. The leader controls setup, pause, and the
return to the lobby; leadership passes to another human if the leader leaves a desktop-hosted room. A phone must keep the app open to host. There is
no public matchmaking, client prediction, or reconnection into a running match.

Round generation fills 50–80% of crate-eligible floor, favoring the upper end of the range. Spawn exits, the temple shelter, traps, gate triggers and conveyors stay clear. Big layouts drop an upgrade from 30% of broken crates; small layouts drop one from 45%.

## Android

The Android app wraps the same `dist/app` build in a Capacitor shell
(`senqx.blastirmish`, Android 7 / API 24 and later, WebView 109+). It runs fully
offline with a bots-only lobby and Sandbox. On Wi-Fi, Host a lobby opens a room on the phone. Friends can discover it from the Android app or desktop launcher, or open its address in a browser. On Android, open Play → Join on Wi-Fi and tap the room name; the guest stays in the app. The LAN switch takes a room without guests offline. Android uses DNS-SD plus UDP discovery. If the list stays empty, the host can tap **Room code** and the guest can open **Join with room code** in Connect. The code contacts the host directly on the same subnet. Office and guest Wi-Fi can block connections between phones even on the same SSID; try a private Wi-Fi network in that case. Only identical game versions can join. The app keeps the screen on and hides the system bars during play. See the [two-phone Wi-Fi acceptance check](docs/android-lan-check.md) to verify discovery, switching and guest gameplay on physical devices.

Requirements: Node.js 22+, JDK 21, and the Android SDK (platform 36, build tools
35). Set `ANDROID_HOME` or write `sdk.dir=...` into an untracked
`platforms/capacitor/android/local.properties`.

```sh
python3 scripts/build_app.py --docker
npm --prefix platforms/capacitor ci
npm --prefix platforms/capacitor run sync
cd platforms/capacitor/android
./gradlew assembleRelease bundleRelease
```

Outputs are an unsigned APK and AAB under `app/build/outputs/`. Release builds
are signed separately with `apksigner` (APK) and `jarsigner` (AAB); keep the key
and its password outside the repository.

## Project layout

```text
src/engine/arena.cpp       Core rules: movement, bombs, explosions, elimination, scoring
src/engine/maps.cpp        Map mechanisms: temple doors, spikes and flood, ice, conveyors, portals, hazards
src/ui/classic.mjs, dunes.mjs, temple.mjs   Art for Classic, Dunes and Wildgrove
src/engine/layout.cpp      Round setup, symmetric layouts, final-hazard schedules
src/engine/bots.cpp        Bot planner: threat timing, safe routes, learned scoring, skill
src/bots/                  Bot brain features, starter and trained weights
src/engine/state_json.cpp  Snapshots for the browser and LAN clients
src/engine/web.cpp         WebAssembly C interface
src/ui/                    Menus, lobby, input, Canvas rendering, themes
tools/lan/engine.cpp       Native engine process used by the LAN host
tools/bot-training/        Offline bot trainer (never shipped in the game)
platforms/capacitor/       Android app shell (Capacitor) around the same web build
scripts/                   App build and LAN host
tests/                     Native engine tests and browser checks
docs/                      Arena design notes, menu flow and the engineering review
```

C++ owns all game state and decisions. JavaScript sends input, interpolates
motion, and draws snapshots. Terrain is cached; small changes repaint only the
affected cells.

## Tests

```sh
ctest --test-dir build-native --output-on-failure
```

Native tests cover movement, collisions, explosions, chain reactions, scoring,
draws, power-ups, map mechanics, hazards, symmetry, conveyors and portals,
bots, and invalid input. Run them with memory and undefined-behavior checks too:

```sh
cmake -S . -B build-sanitize -DCMAKE_BUILD_TYPE=Debug \
  -DCMAKE_CXX_FLAGS="-fsanitize=address,undefined -fno-omit-frame-pointer"
cmake --build build-sanitize -j4 && ctest --test-dir build-sanitize --output-on-failure
```

The browser checks drive a headless Chrome over the DevTools protocol on
`127.0.0.1:18801`, against the static app on `127.0.0.1:18800`. Run them one
at a time, because they share one browser tab:

```sh
node tests/browser.mjs        # gameplay, HUD, phone layouts, pause, results
node tests/maps-browser.mjs   # map mechanics, visuals, terrain cache
node tests/menu-browser.mjs   # main menu, offline play, LAN discovery
node tests/lobby-browser.mjs  # lobby rules and arena selection
node tests/audio-browser.mjs  # music, effects, volume sliders and levels
node tests/lan-browser.mjs    # two browsers in one LAN match
python3 tests/lan.py          # LAN host protocol
python3 tests/discovery.py    # UDP lobby discovery
node tests/performance.mjs    # frame and simulation timing
```

See the [engineering review](docs/review.md) for measured performance and
known limitations.

## Bots

Each bot plans with the same information a player has. It predicts when every
visible bomb, chain reaction, fire, spike and announced hazard makes a tile
lethal, finds every route that stays clear of those moments, and only places a
bomb after confirming an escape. A small learned brain of 25 weights scores the
reachable destinations and the option of bombing now; it was trained offline by
self-play, see [bot training](tools/bot-training/README.md). Bots cannot see
inside the Wildgrove temple or the hidden order of the final hazard.

The lobby's bot skill slider runs from 0% to 110%. Lower skill means slower
reactions to new bombs, slower and noisier decisions, overlooked chain
reactions and less attention to opponents. 100% is the trained bot with
human-like reaction time; 110% (Hardcore) removes every handicap.

## Code style

C++ uses `.clang-format`; JavaScript, CSS, and HTML use Prettier, and ESLint
checks the UI and browser tests. Python uses Black. Generated weights in
`src/bots/trained_brain.hpp` are written by the trainer.

```sh
npm install        # pinned development tools only; the game has no npm dependencies
npm run lint       # ESLint and Prettier check
npm run format     # apply Prettier
```

Android ranked multiplayer is available as a configurable closed-test build. The default web and Android distributions stay guest-only until a Play Games project and HTTPS service are configured. See [ranked setup and competition rules](docs/ranked.md).
