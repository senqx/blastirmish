# Blastirmish guest lobby and LAN checkpoint

Bot evolution is paused; experimental direct-control models are not installed.
This checkpoint adds playable guest lobbies, four arena themes, FFA/2v2 and a
small LAN host while preserving the C++ engine / separate browser UI structure.

## Flow

Main menu → guest nickname → lobby → host arena/layout selection → match.
Play vs bots pre-fills three bots. Host & play starts with empty slots. LAN guests
join the room served by the host's local address. Empty and waiting slots do not
spawn players. At least two active participants are required; teams require
four participants split two per side. The selected arena/layout and lineup
persist through up to seven rounds, with first-to-three wins and the existing
one-second confirmation/draw window. Surviving teammates celebrate together.

Nicknames are session-only. Public matchmaking remains inactive. Local play
and LAN share the lobby controls and map picker; only their transport differs.
LAN rooms use native authoritative simulation and 20Hz shared snapshots. The
creator controls setup, pause and next round. Departing players are eliminated;
creator departure closes the room. Missing client heartbeats expire after eight
seconds. No cloud service or account backend is involved.

## Arenas

All initial layouts are symmetric across both axes. Each theme has Big, Small
and Open variants, with hazards beginning at 100 game seconds and no safe ground
remaining at 160. Theme accents reuse the existing cartoon terrain geometry.

- Voncano: volcanic collapse and lava.
- Wildgrove: paired pressure plates, temporary vine gates and floodwater.
- Frostfall: longer movement coasting and thawing ice over water.
- Foundry: center-directed conveyor lanes carrying players and bombs, plus meltdown.

Bombs moved by conveyors retain fuse, range, owner and chain-reaction behavior.
Jungle gates do not close onto occupied players, bombs or active fire. Team
bombs still damage teammates, but friendly eliminations are not enemy kills.

## Validation

Native and sanitizer checks cover minimum lineup, balanced teams, shared team
scoring and draws, map/layout persistence, symmetry, final hazard coverage,
longer Ice sliding, pressure plates and gates, and conveyor-driven bombs.
Browser checks cover guest names as plain text, lobby restrictions, arena entry,
phone layout, controls and existing visual behavior. LAN tests exercise two
clients, input ownership, host permissions, shared state, human-only 1v1,
mixed 2v2, pause and disconnects.

## Limits

LAN currently serves one four-participant room per host process. There is no
public matchmaking, Internet service, active-match reconnection, prediction or
lag compensation. New themes are playable first passes and can receive further
art direction. Team bots use the existing controller with teammate target
filtering; no new bot training is part of this checkpoint.

All listed acceptance suites passed. The unthrottled desktop browser at a
390 × 844 viewport measured live frame work p95 5.5ms, max 38.5ms. Synthetic
90Hz frame work p95 was 11.5ms (11.11ms budget), with a 236.8ms maximum.
This is not a sustained 90FPS or phone-hardware claim. Detailed results are in
`lobby-lan-validation.json`. Per-shape terrain filters were removed after they
caused long browser stalls during LAN testing.

The source and built browser are saved in
`checkpoints/blastirmish-lobby-lan-2026-11-25.tar.gz`, with a SHA-256 manifest.
This workspace has no Git repository, so the checkpoint is an archive rather
than a commit or published release.
