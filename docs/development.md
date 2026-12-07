# Developing Blastirmish

Start with the [browser build](../README.md#run-in-a-browser). The build script compiles the engine with Emscripten and assembles the static game in `dist/app/`. Docker needs access to the checkout as a bind mount. If you have a local Emscripten SDK activated, run `python3 scripts/build_app.py` without `--docker`.

## Host a LAN lobby

Build the web app first. Then, from the repository root, use CMake 3.16+ and a C++17 compiler to build the native engine and start the desktop host:

```sh
cmake -S . -B build-native -DCMAKE_BUILD_TYPE=Release
cmake --build build-native --parallel
python3 scripts/serve_lan.py --port 18810
```

Open **http://localhost:18810** and choose **Play → Host a lobby**. Friends running the same game version can discover the room on the same Wi-Fi. Browser guests can also open the local network address printed by the launcher. The [two-phone check](android-lan-check.md) covers joining, room codes, and what to expect during a disconnect.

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

The LAN event stream sends a full snapshot when a client connects, followed by compact deltas over the ordered SSE/TCP stream. Each connection has its own baseline; reconnecting starts with a new full snapshot. The frame encoder check covers changed player fields, terrain edits, and round-boundary resynchronization.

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
