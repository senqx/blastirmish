# Blastirmish

A bomb can clear a path, trap a rival, or cut off your own escape. **Blastirmish** is a 2–4 player arena game for Android and the browser. Play a free-for-all or team up for 2v2. The first player or team to win three rounds takes the match.

**[Download for Android](https://github.com/senqx/blastirmish/releases/latest)** · [Play in a browser from source](#run-in-a-browser) · [Report an issue](https://github.com/senqx/blastirmish/issues)

![A cross-shaped explosion reaches across the edge of the Volcano arena as three miners shelter among stone pillars and wooden crates.](docs/images/volcano-match.webp)

## Start playing

On Android, download the **APK** from the latest release and install it. Choose a nickname; the first launch includes a short tutorial. You can reopen **How to play** from the main menu.

| I want to… | From the Play menu |
| --- | --- |
| Play a quick match | **Offline → Play against bots**. Pick an arena and set bot skill anywhere from 0% to 110%. No account or connection needed. |
| Play with friends | **Multiplayer · LAN → Host a lobby** on one device. On the others, choose **Join on Wi-Fi** and tap the host’s lobby. Use the same game version and Wi-Fi network on every device. |
| Try an arena by myself | **Offline → Sandbox**. Paint tiles, test upgrades, or trigger the final hazard without waiting for the clock. |

Public multiplayer is **LAN only**. If a friend's lobby doesn't appear, try **Join with room code** or follow the [two-phone Wi-Fi guide](docs/android-lan-check.md). Ranked online matchmaking is planned.

**Controls:** On a phone, steer with your left thumb and tap the bomb button with your right. Settings lets you choose arrows, a fixed joystick, or drag from wherever your thumb lands. On a keyboard, move with **WASD** or the **arrow keys**, plant with **Space**, and pause with **Esc** or **P**.

## Six arenas, six reasons to keep moving

Each arena has a **Big** and **Small** layout. Starting terrain and crates mirror across both axes, so every player has room to leave their corner. If the round is still going at **1:20**, the arena itself joins the fight.

| Arena | What changes the fight |
| --- | --- |
| **Classic** | Break brick blocks to open lanes. Walls drop in a spiral, closing escape routes one tile at a time. |
| **Volcano** | Watch for cracks underfoot. You stop at exposed lava, but a tile that collapses takes you with it. |
| **Wildgrove** | Enter temple gates from their trigger side, time your move past the spikes, and stay ahead of the poison flood. |
| **Frostfall** | Ice cracks under repeated blasts. Standing still can freeze you into a shell that absorbs an explosion, but it won’t save you from the avalanche. |
| **Lab** | Conveyors carry players and flasks through paired portals. When containment fails, the central black hole pulls the floor into orbit. |
| **Dunes** | A blast can wake a sandworm. Later, a giant worm swallows whole patches of ground, including anyone still standing there. |

## Host a LAN game on Linux

Download and extract the [C++ desktop host for Linux x86-64](https://github.com/senqx/blastirmish/releases/tag/v1.1.2-desktop). From the extracted directory run:

```sh
./native_host app 18810 --bind 0.0.0.0
```

Open the desktop’s Wi-Fi address on port 18810 and choose **Play → Host a lobby**. Friends can open the same address in a browser or join through **Connect** in the matching Android 1.1.2 client.

## Run in a browser

From a checkout of this repository, with Python 3.10+ and Docker installed:

```sh
python3 scripts/build_app.py --docker
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist/app
```

Open **http://localhost:8080** to play against bots or use Sandbox. To host friends from a computer, use the [desktop LAN launcher instructions](docs/development.md#host-a-lan-lobby) instead.

## Inside the project

The [C++17 engine](src/engine/) owns movement, collisions, explosions, and scoring. The same rules run as WebAssembly in the browser and Android app, and natively in the desktop LAN host. The [game client](src/ui/) draws the arenas in Canvas and synthesizes the music and effects with Web Audio. The [bot trainer](tools/bot-training/README.md) runs separately; players don’t need it installed.

- [Development guide](docs/development.md): build the Android app, host a LAN lobby, or run the test suites.
- [Release history](https://github.com/senqx/blastirmish/releases): signed Android downloads and changes by version.
- [MIT license](LICENSE).

Found a bug? Include the game version, map, and steps to reproduce. For a LAN issue, include which device hosted and what the other player saw.
