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
