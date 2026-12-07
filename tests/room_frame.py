#!/usr/bin/env python3
import copy
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from room_frame import room_frame

peer = {}
room = {
    "phase": "game",
    "revision": 1,
    "slots": [],
    "state": {
        "round": 1,
        "time": 0.0,
        "terrainRevision": 4,
        "grid": [["floor", "fragile"], ["solid", "floor"]],
        "players": [{"id": 0, "x": 1.0, "alive": True}],
        "fire": [],
    },
}
initial = room_frame(peer, room)
assert initial == {"frame": 1, "room": room}

# Lobby metadata must still propagate while no match state exists.
lobby_peer = {}
lobby = {"phase": "lobby", "slots": [None], "state": None, "revision": 1}
lobby_initial = room_frame(lobby_peer, lobby)
changed_lobby = {**lobby, "slots": [{"kind": "human", "name": "Guest"}], "revision": 2}
lobby_delta = room_frame(lobby_peer, changed_lobby)
assert lobby_delta["patch"]["slots"] == changed_lobby["slots"]
assert lobby_delta["base"] == lobby_initial["frame"]

next_room = copy.deepcopy(room)
next_room["state"]["time"] = 0.05
next_room["state"]["players"][0]["x"] = 1.25
next_room["state"]["fire"] = [[1, 2.0]]
delta = room_frame(peer, next_room)
assert delta["base"] == initial["frame"]
assert delta["state"] == {"time": 0.05, "fire": [[1, 2.0]]}
assert delta["players"] == {0: {"x": 1.25}}
assert "grid" not in delta["state"]

# An unchanged frame carries no application data; the SSE handler keeps an
# idle connection alive with a comment rather than empty numbered frames.
assert room_frame(peer, next_room) is None

# Terrain changes transmit only edited cells, while the retained baseline
# remains immutable for subsequent comparisons.
terrain = copy.deepcopy(next_room)
terrain["state"]["grid"][0][1] = "void"
terrain["state"]["terrainRevision"] += 1
terrain_delta = room_frame(peer, terrain)
assert terrain_delta["tiles"] == [1, "void"]
assert peer["room"]["state"]["grid"][0][1] == "void"
assert next_room["state"]["grid"][0][1] == "fragile"

# A phase or round transition invalidates the delta chain and sends a baseline.
new_round = copy.deepcopy(terrain)
new_round["state"]["round"] += 1
full = room_frame(peer, new_round)
assert full["room"] == new_round and "base" not in full
print("PASS SSE full baselines, compact deltas, terrain edits and round resynchronization")

assert terrain_delta["frame"] == delta["frame"] + 1
resized = copy.deepcopy(terrain)
resized["state"]["grid"] = [["floor"]]
reset = room_frame(peer, resized)
assert reset["room"] == resized
resized["state"]["grid"][0][0] = "void"
assert reset["room"]["state"]["grid"] == [["floor"]]
changed_lobby["slots"][0]["name"] = "Renamed"
assert room_frame(lobby_peer, changed_lobby)["patch"]["slots"][0]["name"] == "Renamed"
assert room_frame(lobby_peer, changed_lobby) is None
assert room_frame({}, changed_lobby) == {"frame": 1, "room": changed_lobby}
