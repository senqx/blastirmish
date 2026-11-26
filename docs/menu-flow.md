# Opening, main menu and play flow

A short vector logo opening leads to Play and Settings. A separate dark
background contains softly animated characters, bombs and explosion shapes;
there is no preloaded arena. Foreground buttons use large mobile touch targets.
Reduced motion follows the device preference and a shared menu/pause setting.

Play opens three routes:

- Host & play: nickname, four-slot lobby, add bots or wait for friends.
- Connect: discover LAN lobbies, select one, nickname, join as a guest.
- Play vs bots: nickname, offline lobby prefilled with three bots.

Both Free for all and Team battle (2 vs 2) use the existing last-survivor round
rules. The host picks the arena and layout before starting a match. At least two
participants are required, and team battle needs two on each side.

The desktop launcher serves the page and performs UDP discovery on port 37088.
It advertises only occupied lobbies. Search results include names, player counts
and modes; users can also enter a host address manually. Browser pages cannot
scan UDP themselves, so the static preview offers manual joining when a local
launcher is unavailable. LAN discovery has been tested locally; router/firewall
behavior across physical devices still needs a playtest.

The native multiplayer engine is created lazily when a network match starts.
A host with only bots leaves the advertised room and starts the WASM game
locally. The lightweight web/discovery helper remains running; no native network
simulation is launched for that bot-only match.

Validation: desktop/mobile menu flow, foreground pointer hit testing, local
and team bot matches, real UDP advertisements, lobby discovery, guest joining,
engine startup/cleanup, and existing LAN protocol tests.
