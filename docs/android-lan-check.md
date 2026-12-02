# Two-phone Wi-Fi acceptance check

Use the same test APK on both phones. The debug app installs as **Blastirmish Test**
alongside the regular game. Use a distinct nickname on each phone. Keep both apps
in the foreground and connect both phones to the same Wi-Fi network.

1. On the guest, open **Play → Connect** before the host creates a room. On the
   host, create a lobby, leave **LAN on** and keep at least one seat empty.
   Within several seconds the host's room should appear without tapping Refresh.
2. Keep Connect open. Turn the host's LAN switch **off**. The room should
   disappear. Turn it **on**; exactly one room should reappear. Tap that room,
   without using a code. Both phones should show both names, in different seats.
3. Start a two-human match. On each phone, move and place a bomb. Both screens
   should show the same player moving and the same bomb owner. Leave the match,
   reverse the host and guest, and repeat.
4. If no room appears, try its **current room code** with a seat still open.
   Codes identify the current listener and can change when LAN is toggled.
   A working code narrows the fault to discovery; it does not prove whether
   the app or the access point dropped the announcement. If the code also
   fails, repeat on home Wi-Fi or a personal hotspot that allows clients
   to communicate. Record the network, Android versions, switch state, and
   whether list discovery and room-code joining worked in each direction.

The desktop browser suite exercises the menus and live match. Its phone bridge
is simulated. The separate JVM test uses the app's actual UDP code on an IPv4
broadcast interface; it does not exercise Android NSD, firmware, or AP policy:

```sh
mkdir -p build-native/tmp
javac -d build-native/tmp platforms/capacitor/android/app/src/main/java/senqx/blastirmish/LobbyBroadcast.java tests/android/LobbyBroadcastTest.java
java -cp build-native/tmp senqx.blastirmish.LobbyBroadcastTest eth0
```

Replace `eth0` with the active LAN interface.

## During the match (1.0.16 LAN preview)

| Scenario | What to check |
| --- | --- |
| Players start together | Both countdowns clear after GO. Movement, releases and bombs agree on both screens. |
| Healthy connection | Human guests have a smoothed round-trip time in ms. The host shows Host (no network hop); bots have no link measurement. |
| Host opens Chrome | Leave Chrome open on the host for a minute, keeping Wi-Fi on. The guest should see Host away, continue playing, and see the clock and bombs progress. Returning should show the current match. |
| Guest opens Chrome | The character stops moving. The host shows Away while presence is received, or Disconnected if the OS suspends communication. Returning to the still-running app resumes its seat. |
| Guest loses connectivity | With the app open, interrupt its connection. The host shows Reconnecting, then Disconnected after eight seconds of silence. The guest marks its link lost and retries. The match and hazards continue; a disconnected character is not invulnerable. |
| Guest leaves from the menu | The host shows Left beside the player's name and the engine eliminates the character. This is not a temporary interruption. |
| Host leaves from the menu | Connected guests return to the menu with a closure message if they receive the final announcement. Lost contact alone is displayed as unreachable because it cannot distinguish network failure from a stopped host. |
| Host is force-stopped, loses power, or changes network/address | The old endpoint cannot keep serving the match. There is no host migration or saved live arena. Create a new lobby. |

Use two actual handsets for the Chrome and Wi-Fi checks. Browser integration tests can suspend the JavaScript room timer, exercise the Android tick event, and drop messages, but cannot reproduce Android firmware's background process policy.

## Hotspot latency check

Install the same test APK on both phones. On the guest, pause and look above
“Paused”: **LAN · Direct stream** means host ticks and controls travel on a
persistent WebRTC data channel; **LAN · Polling** means the HTTP fallback is
in use. Both work without an internet relay. The host still decides movement,
collisions, bomb placement, and results. Pausing the guest locally doesn't
pause the host's engine.

During play, note the guest's usual RTT and spikes over a minute, then swap
hosts and repeat. This is an application round trip (including both game
runtimes), not Wi-Fi signal strength or input-to-display delay. Direct mode
times an echo on the game channel; fallback times the state RPC. Up to 60 ms
shows three green bars, 61–120 ms two yellow, above 120 ms one red.
Host, away and disconnected states are labeled rather than assigned a made-up
ping. Interrupt Wi-Fi and reconnect during a round: the guest should retain
its seat, resume on a complete snapshot and renegotiate direct mode when
possible. Low-latency Wi-Fi mode is requested during human LAN matches on
Android 10+; whether it affects a tethering radio depends on the handset.

After a casual match, have one guest tap Rematch. The other players should
see their name and the countdown. The last human vote restores the shared
lobby with its seats intact; it does not start the next game. Repeat once
with a player choosing Main menu and once with someone ignoring the vote:
everyone should land on the main menu. Bots never cast a vote.
