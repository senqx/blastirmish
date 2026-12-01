# Opening, main menu and play flow

A short vector logo opening leads to Play and Settings. A separate dark
background contains softly animated characters, bombs and explosion shapes;
there is no preloaded arena. Foreground buttons use large mobile touch targets.
Reduced motion follows the device preference and a shared menu/pause setting.

Play opens four routes:

- Host & play: nickname, four-slot lobby, add bots or wait for friends.
- Connect: discover LAN lobbies, select one, nickname, join as a guest.
- Play vs bots: nickname, offline lobby prefilled with three bots.
- Sandbox: arena and layout, then play alone with the Sandbox tools panel
  (upgrades, hazard timing, map editing, bots, invincibility). Rounds never end;
  leave through the pause menu.

Both Free for all and Team battle (2 vs 2) use the existing last-survivor round
rules. The host picks the arena and layout before starting a match. At least two
participants are required, and team battle needs two on each side.

## Match flow

```text
Lobby → arena → [3-2-1 countdown → round → result] × up to 7 → match result
                                       ↑ automatic after 5 s       ├ Rematch
                                                                   ├ Back to lobby
                                                                   └ Main menu
```

- The countdown holds the simulation, so nobody moves before "GO!". The LAN
  host holds its native simulation for the same three seconds and pauses the
  countdown while the room is paused.
- Round results appear after the winner's celebration, with a "Next round in
  5" countdown; there is no button to press. Over LAN, the host starts the next
  round itself (6.8 seconds after the result, the same timing as offline), so it
  does not depend on any one browser. A paused room holds the countdown.
- Offline matches end with **Rematch**, which keeps the lineup, arena, layout
  and bot skill. LAN matches return everyone to the shared lobby.
- Escape and the Android back button pause a match, close pause sub-pages, and
  step back through menu pages. On the result screen, back is ignored so a
  stray press cannot skip a round.
- The last nickname is stored on the device to prefill the next lobby; there
  are no accounts. The screen is kept awake during a match where supported; the Android app keeps it on while open.

On Android, Create lobby starts the phone host and advertises the available seats.
Connect refreshes the Wi-Fi room list while open. Guests stay in the installed
app and communicate with the selected host on that network. A room is hidden
when it fills, goes offline, or starts a match. An Android host with an open seat can show a room code. Connect accepts that code even when multicast and broadcast announcements are filtered; it still checks reachability, version and room capacity. A code cannot bypass Wi-Fi client isolation. Both phones need the same version.

In Team Battle the lineup shows two seats per team. Any human can take an empty
seat or switch with a bot. Human opponents must accept a swap; a requester can
cancel. Switching teams keeps the same connection, character color and crown.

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
