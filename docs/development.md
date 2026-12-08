# Developing Blastirmish

Start with the [browser build](../README.md#run-in-a-browser). The build script compiles the engine with Emscripten and assembles the static game in `dist/app/`. Docker needs access to the checkout as a bind mount. If you have a local Emscripten SDK activated, run `python3 scripts/build_app.py` without `--docker`.

## Host a LAN lobby

Build the web app first. Then, from the repository root, use CMake 3.16+ and a C++17 compiler to build the native engine and start the desktop host:

```sh
cmake -S . -B build-native -DCMAKE_BUILD_TYPE=Release
cmake --build build-native --parallel
build-native/tools/lan/host/native_host dist/app 18810 --bind 0.0.0.0
```

Open **http://localhost:18810** and choose **Play → Host a lobby**. Friends running the same game version can discover the room on the same Wi-Fi. Browser guests can also open http:// followed by the desktop Wi-Fi address and port 18810. The [two-phone check](android-lan-check.md) covers joining, room codes, and what to expect during a disconnect.

## Build for Android

The [Capacitor app](../platforms/capacitor/) packages the same web build. Install Node.js 22+, JDK 21, and Android SDK platform 36 with build tools 35. Set `ANDROID_HOME` or set `sdk.dir` in an untracked `platforms/capacitor/android/local.properties`. After building `dist/app/`:

```sh
npm --prefix platforms/capacitor ci
npm --prefix platforms/capacitor run sync
cd platforms/capacitor/android
./gradlew assembleDebug
```

Install `app/build/outputs/apk/debug/app-debug.apk` for local testing. For release packaging use `./gradlew assembleRelease bundleRelease`; sign the release artifacts with your own key outside the repository. For optional Google Play Games integration, see [ranked setup](ranked.md).

## Run checks

From the repository root, after the native build above:

```sh
ctest --test-dir build-native --output-on-failure
npm ci
npm run lint
python3 tests/room_frame.py
```

The LAN event stream sends a full snapshot when a client connects, followed by compact deltas over the ordered SSE/TCP stream. Android HTTP polling uses the same frame format. An initial `ack: -1` or a mismatched acknowledgement gets a full snapshot. A matching acknowledgement gets a delta, or just `frame` and `base` at the same number when nothing changed. Polling retains one baseline per guest, independent of SSE; requests without `ack` keep the unnumbered snapshot response. Each SSE connection has its own baseline; reconnecting starts with a new full snapshot. The frame encoder check covers changed player fields, terrain edits, and round-boundary resynchronization.

The [native engine tests](../tests/engine.cpp) cover gameplay rules, arena generation, hazards, and scoring. To check the UI or networking, start the LAN launcher on port 18810, then run the following in **separate terminals** with the built app and a recent Chrome installation:

```sh
python3 -m http.server 18800 --bind 127.0.0.1 --directory dist/app
```

```sh
google-chrome --headless=new --remote-debugging-port=18801 --user-data-dir="$(mktemp -d)" about:blank
```

Run the browser suites **one at a time**; each takes over the test browser. Use Node.js 22+.

```sh
node tests/browser.mjs        # gameplay, input, results
node tests/menu-layout.mjs    # controls and menus on landscape phones
node tests/maps-browser.mjs   # map mechanics and rendering
node tests/audio-browser.mjs  # sound effects and music
node tests/lan-browser.mjs   # host and guest in the same match
python3 tests/lan.py          # LAN room protocol
python3 tests/discovery.py    # local lobby discovery
```

For bot experiments, use the [separate training guide](../tools/bot-training/README.md).

## Desktop host comparison

The desktop host runs the C++ arena in its HTTP process. The Python reference host runs the arena as a child process for comparison tests. It binds to
loopback by default and lists its own lobby. For an Android playtest on a private
Wi-Fi network, run one desktop host at a time. On Linux the native host also
answers Android discovery probes when started with an explicit bind address.

```sh
build-native/tools/lan/host/native_host dist/app 18810 --bind 0.0.0.0
```

Open the desktop's Wi-Fi address on port 18810, choose **Play → Host a lobby**,
then choose **Play → Connect** on the Android device using the matching build.
The Python host uses the same flow. Allow TCP 18810 and UDP 37088 on the private
network. A phone browser can also open the desktop URL directly.

Build the web app first, then build and compare both desktop hosts. The desktop
target fetches two checksum-pinned headers on its first configure. For offline
builds, point `BLAST_HOST_HEADERS` at a directory containing the pinned
`httplib.h` and `json.hpp`.

```sh
python3 scripts/build_app.py --docker
cmake -S . -B build-native -DCMAKE_BUILD_TYPE=Release -DBLASTIRMISH_NATIVE_HOST=ON
cmake --build build-native -j2
ctest --test-dir build-native --output-on-failure
python3 tests/room_frame.py
python3 tests/host/parity.py build-native
python3 tests/host/load.py build-native
```

The replay uses a fixed seed and clock, compares every sampled HTTP room and
passes selected SSE packets through the shipped JavaScript decoder. The Linux
load test starts each host twice in Python/native/native/Python order. Each
trial runs four four-seat match cycles, with three active readers and one small
receive window left unread. It records TCP send queues, tick intervals, input
acknowledgements, reconnect baselines, process resources and the effect of a
200 ms process suspension. The suspension covers the child engine for Python
and the entire native host for C++. The two cases represent the respective
engine process boundaries.

To test an individual server, run either command in a separate terminal.

```sh
python3 scripts/serve_lan.py --bind 127.0.0.1 --port 18810
build-native/tools/lan/host/native_host dist/app 18810
```

Run `tests/lan.py` and `tests/lan-browser.mjs` against that server using the
commands above. Override `BLAST_TEST_URL`, `BLAST_STATIC_URL` and
`BLAST_CHROME_URL` to use different host, static and Chrome debugging ports.
On a fresh room, measure four-seat movement with one rendered client:

```sh
node tests/host/movement.mjs http://127.0.0.1:18801 http://127.0.0.1:18810
```

### Local comparison on 7 December 2026

| Measurement | Python host | C++ host (default) |
| --- | ---: | ---: |
| Input acknowledgement p95, two trials of 64 requests | 5.0–5.1 ms | 2.9–3.2 ms |
| Tick interval p95, 50 ms target | 52.2–52.9 ms | 50.8–50.9 ms |
| Slowest reconnect to a complete room, per trial | 6.3–7.1 ms | 2.2–2.7 ms |
| Input acknowledgement during a 200 ms engine suspension | 202–203 ms | 204–205 ms |
| CPU time during each active sample, including the child engine | 410–430 ms | 170–200 ms |
| Keydown to first movement sampled on an animation frame, p95 across two runs | 97–107 ms | 76–93 ms |
| Largest continued travel in the old direction across eight reversals in the second run | 0.49 tiles | 0.13 tiles |

Each movement run sampled 24 alternating inputs per host on desktop Chrome.
It measures the same interpolated coordinate used for drawing. A physical
display and Wi-Fi add delays outside this measurement. Every slow reader
accumulated queued bytes while healthy clients continued receiving updates.
After each cycle, thread and socket counts returned to their idle levels and
Python released its engine child. Python RSS grew by about 0.6 MiB across
four cycles in each trial. Native RSS ended at its starting value. Four cycles
give limited evidence about long-running memory growth.

The C++ host is the desktop default. Both hosts delayed gameplay during an engine stall. Real Android Wi-Fi play and discovery remain device checks.
On two phones, host and join over Wi-Fi, reverse direction, place bombs, pause,
background and resume the guest, complete a rematch, and swap host and guest.
Record device models, versions, observed stalls and reconnect outcomes.
