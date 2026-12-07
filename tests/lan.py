#!/usr/bin/env python3
import json, threading, time, urllib.request, urllib.error

BASE = "http://127.0.0.1:18810"


def call(path, data={}, token=None, expect=200):
    if path == "join" and "version" not in data:
        from pathlib import Path
        data = {**data, "version": json.loads((Path(__file__).resolve().parents[1]/"src/ui/build.json").read_text())["version"]}
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(
        BASE + "/api/" + path, data=json.dumps(data).encode(), headers=headers
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as response:
            status = response.status
            body = json.load(response)
    except urllib.error.HTTPError as error:
        status = error.code
        body = json.load(error)
    assert status == expect, (path, status, body)
    return body


call("join", {"nickname":"Old", "version":"1.0.10"}, expect=409)
call("join", {"nickname":"Missing", "version":None}, expect=409)
host = call("join", {"nickname": "Host"})
guest = call("join", {"nickname": "Guest"})
assert (host["seat"], guest["seat"]) == (0, 1)
h, g = host["token"], guest["token"]
try:
    call(
        "configure",
        {"mode": "ffa", "slots": [{}, {}, {"kind": "bot", "team": 0}, {}]},
        g,
        400,
    )
    call("start", {"theme": 2, "layout": 0, "skill": 60}, g, 400)
    reply = call("start", {"theme": 2, "layout": 0, "skill": 60}, h)["room"]
    state = reply["state"]
    assert state["arena"] == "ice" and sum(p["active"] for p in state["players"]) == 2
    assert state["players"][0]["alive"] and not state["players"][2]["alive"]
    assert reply["countdown"] > 2
    call("input", {"bomb": True}, h)
    assert not call("input", {}, h)["room"]["state"]["bombs"], "No bombs before GO"
    time.sleep(reply["countdown"] + 0.2)  # The round starts after the countdown.
    call("input", {"x": -1, "y": 0, "seat": 0}, g)
    time.sleep(0.15)
    state = call("input", {"x": 0, "y": 0}, g)["room"]["state"]
    assert (
        state["players"][1]["x"] < 12 and state["players"][0]["x"] == 2
    ), "Client controls only its own seat"
    call("input", {"bomb": True}, h)
    state = call("pause", {"paused": True}, h)["room"]["state"]
    assert any(b["owner"] == 0 for b in state["bombs"])
    before = state["time"]
    time.sleep(0.15)
    assert call("pause", {"paused": True}, h)["room"]["state"]["time"] == before
    call("pause", {"paused": False}, h)
    # SSE supplies the same authoritative state to both clients.
    snapshots = []
    for token in (h, g):
        req = urllib.request.Request(BASE + "/api/events?token=" + token)
        stream = urllib.request.urlopen(req, timeout=5)
        first = json.loads(stream.readline().decode()[6:])
        assert "room" in first and "frame" in first, "Each SSE connection starts with a full baseline"
        second = json.loads(stream.readline().decode()[6:])
        assert second.get("base") == first["frame"] and "room" not in second, "Subsequent SSE events are deltas"
        snapshots.append(first["room"])
        stream.close()
    assert all(s["state"]["arena"] == "ice" and s["phase"] == "game" for s in snapshots)
    call("leave", {}, g)
    state = call("input", {}, h)["room"]["state"]
    assert not state["players"][1]["alive"]
    call("leave", {}, h)
finally:
    call("leave", {}, g, 401)
    # Host may already have been removed by stream closure.
    try:
        call("leave", {}, h)
    except AssertionError:
        pass
print(
    "PASS LAN join, host permissions, human-only 1v1, input ownership, bombs, pause, snapshots and disconnect"
)
# A fresh room supports mixed humans/bots and team selection.
a = call("join", {"nickname": "Host2"})
b = call("join", {"nickname": "Guest2"})
h, g = a["token"], b["token"]
try:
    slots = [
        {"team": 0},
        {"team": 1},
        {"kind": "bot", "team": 1},
        {"kind": "bot", "team": 0},
    ]
    room = call("configure", {"slots": slots, "mode": "teams"}, h)["room"]
    def chair(token, action, target=None, error=200):
        return call("chairs", {"action": action, "target": target, "revision": room["revision"]}, token, error).get("room")
    room = chair(g, "choose", 0)
    assert room["swap"] == {"from": 1, "to": 0}
    chair(g, "accept", error=400)
    room = chair(h, "decline")
    assert room["chairs"] == [0,1,2,3] and room["swap"] is None
    room = chair(h, "choose", 1)
    room = chair(g, "accept")
    assert room["chairs"] == [1,0,2,3] and room["leader"] == 0
    room = chair(g, "choose", 0)
    room = chair(h, "accept")
    state = call("start", {"theme": 3, "layout": 0, "skill": 60}, h)["room"]["state"]
    assert state["teamMode"] and state["arena"] == "lab" and state["conveyors"]
    assert [p["team"] for p in state["players"]] == [0, 1, 1, 0]
    call("leave", {}, h)
    room = call("input", {}, g)["room"]
    assert room["phase"] == "game" and room["leader"] == 1
finally:
    call("leave", {}, g)
print("PASS mixed 2v2 lineup, Lab configuration and automatic leadership succession")

# Leadership transfers preserve seats and grant authority only to humans.
a = call("join", {"nickname": "Creator"})
b = call("join", {"nickname": "Successor"})
h, g = a["token"], b["token"]
try:
    slots = [{}, {}, {"kind": "bot", "team": 1}, {}]
    call("configure", {"slots": slots, "mode": "ffa"}, h)
    call("leader", {"seat": 2}, h, 400)
    call("leader", {"seat": 1}, g, 400)
    room = call("leader", {"seat": 1}, h)["room"]
    assert room["leader"] == 1 and room["slots"][0]["name"] == "Creator"
    call("configure", {"slots": slots, "mode": "ffa"}, h, 400)
    call("configure", {"slots": slots, "mode": "ffa"}, g)
    call("start", {"theme": 0}, h, 400)
    state = call("start", {"theme": 0}, g)["room"]["state"]
    assert sum(p["active"] for p in state["players"]) == 3
    call("pause", {"paused": True}, h, 400)
    call("pause", {"paused": True}, g)
    call("leader", {"seat": 0}, g, 400)
    call("leave", {}, g)
    assert call("input", {}, h)["room"]["leader"] == 0
finally:
    try:
        call("leave", {}, h)
    except AssertionError:
        pass
    try:
        call("leave", {}, g)
    except AssertionError:
        pass
print(
    "PASS human-only leadership transfer, stable seats, authority revocation and succession"
)

# The host advances rounds itself; check the timing rules without a full round.
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from scripts.arena_room import Room, ROUND_BREAK

room = Room(None)
commands = []
room.command = lambda text: commands.append(text) or True
room.phase = "game"
room.slots = [{"kind": "human"}, {"kind": "human"}, None, None]
room.state = {"result": {"matchOver": False}}
room.advance(100.0, 0.05)
room.advance(100.0 + ROUND_BREAK - 0.1, 0.05)
assert not commands, "The result stays on screen for the whole break"
room.paused = True
room.advance(100.0 + ROUND_BREAK, 1.0)
room.paused = False
room.advance(100.0 + ROUND_BREAK + 0.5, 0.05)
assert not commands, "Pausing holds the next-round countdown"
room.advance(100.0 + ROUND_BREAK + 1.1, 0.05)
assert commands == ["next"] and room.result_at is None and room.phase == "game"
room.state = {"result": {"matchOver": False}}
room.slots = [{"kind": "human"}, None, None, None]
room.advance(200.0, 0.05)
room.advance(200.0 + ROUND_BREAK, 0.05)
assert room.phase == "lobby", "Too few players left returns the room to the lobby"
room.phase = "game"
room.state = {"result": {"matchOver": True}}
room.advance(300.0, 0.05)
room.advance(400.0, 0.05)
assert room.phase == "game", "The shared round timer does not advance a finished match"
print("PASS automatic next round, paused countdown and lobby fallback")

from scripts.serve_lan import LanRoom

def finished():
    room = LanRoom(None)
    room.phase = "game"
    room.state = {"result": {"matchOver": True}}
    for seat in range(4):
        room.clients[str(seat)] = {"seat":seat, "seen":time.monotonic()}
        room.slots[seat] = {"kind":"human", "name":str(seat)}
    room.advance(time.monotonic(), 0)
    return room

room = finished()
for seat in [0, 1, 1, 2]:
    room.vote(seat)
assert room.phase == "game" and room.snapshot()["rematch"]["yes"] == [0, 1, 2]
room.vote(3)
assert room.phase == "lobby" and room.state is None and len(room.clients) == 4
room = finished()
room.vote(3)
room.leave("1")
assert room.phase == "closed" and room.snapshot()["closeReason"]
room = finished()
room.vote(0)
room.advance(room.vote_end, 0)
assert room.phase == "closed" and not room.votes
print("PASS four-human rematch, duplicate votes, decline and authoritative timeout")
