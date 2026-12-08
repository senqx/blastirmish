"""Compare actual HTTP rooms at fixed steps and decode both real SSE streams."""

import argparse
import json
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from contextlib import ExitStack
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
VERSION = json.loads((ROOT / "dist/app/build.json").read_text())["version"]
parser = argparse.ArgumentParser()
parser.add_argument("build", type=Path)
parser.add_argument("--port", type=int, default=19810)
args = parser.parse_args()
build = args.build.resolve()


class Host:
    def __init__(self, port, command, stack):
        self.url = f"http://127.0.0.1:{port}/api/"
        self.process = subprocess.Popen(
            command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True
        )
        stack.callback(self.close)
        self.tokens = []
        self.stream = None
        self.trace = stack.enter_context(tempfile.TemporaryFile(mode="w+"))
        for _ in range(100):
            try:
                with urllib.request.urlopen(self.url + "version", timeout=1) as r:
                    assert json.load(r)["version"] == VERSION
                break
            except OSError:
                if self.process.poll() is not None:
                    raise RuntimeError("Host failed to start")
                time.sleep(0.05)
        else:
            raise TimeoutError(self.url)

    def close(self):
        if self.stream:
            self.stream.close()
        self.process.stdin.close()
        try:
            self.process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            self.process.kill()
            self.process.wait()
        assert self.process.returncode == 0, self.process.returncode

    def call(self, action, seat, data):
        headers = {"Content-Type": "application/json"}
        if self.tokens:
            headers["Authorization"] = "Bearer " + self.tokens[seat]
        req = urllib.request.Request(
            self.url + action, json.dumps(data).encode(), headers
        )
        with urllib.request.urlopen(req, timeout=3) as r:
            result = json.load(r)
        if action == "join":
            self.tokens.append(result.pop("token"))
        return result

    def step(self):
        self.process.stdin.write("0.0625\n")
        self.process.stdin.flush()
        assert self.process.stdout.readline().strip() == "ok"

    def event(self, room, reconnect=False):
        if reconnect or not self.stream:
            if self.stream:
                self.stream.close()
            self.stream = urllib.request.urlopen(
                self.url + "events?token=" + self.tokens[0], timeout=4
            )
        for line in self.stream:
            if line.startswith(b"data:"):
                packet = json.loads(line[5:])
                self.trace.write(json.dumps(dict(packet=packet, expected=room)) + "\n")
                if reconnect:
                    assert packet["frame"] == 1 and packet["room"] == room
                return
        raise EOFError("SSE closed")


def compare(a, b, path="room"):
    if isinstance(a, dict) and isinstance(b, dict) and a.keys() == b.keys():
        for key in a:
            compare(a[key], b[key], f"{path}.{key}")
        return
    if isinstance(a, list) and isinstance(b, list) and len(a) == len(b):
        for i, (x, y) in enumerate(zip(a, b)):
            compare(x, y, f"{path}[{i}]")
        return
    if (
        not isinstance(a, (dict, list))
        and isinstance(a, bool) == isinstance(b, bool)
        and a == b
    ):
        return
    raise AssertionError(f"{path}: {str(a)[:140]} != {str(b)[:140]}")


with ExitStack() as stack:
    reference = Host(
        args.port,
        [
            sys.executable,
            ROOT / "tests/host/reference.py",
            build / "lan_engine",
            str(args.port),
        ],
        stack,
    )
    candidate = Host(
        args.port + 1,
        [
            build / "tools/lan/host/native_host",
            ROOT / "dist/app",
            str(args.port + 1),
            "--scripted",
        ],
        stack,
    )
    hosts = (reference, candidate)
    poll_traces = {}
    count = 0

    def action(name, seat=0, **data):
        global count
        responses = [h.call(name, seat, data) for h in hosts]
        compare(*responses, name)
        count += 1
        return responses[0].get("room")

    def steps(n):
        for _ in range(n):
            for h in hosts:
                h.step()
            room = action("state")
        return room

    def checkpoint(room, reconnect=False):
        for h in hosts:
            h.event(room, reconnect)

    def poll(seat, ack, expected, full=False, no_change=False, drop=False):
        packets = [h.call("state", seat, {"ack": ack}) for h in hosts]
        compare(*packets, "poll")
        packet = packets[0]
        if full:
            assert packet["room"] == expected and "base" not in packet
        else:
            assert "room" not in packet and packet["base"] == ack
            if no_change:
                assert packet == {"frame": ack, "base": ack}
            else:
                assert packet["frame"] == ack + 1
        if not drop:
            poll_traces.setdefault(seat, []).append(dict(packet=packet, expected=expected, ack=ack))
        return packet["frame"]

    for i in range(4):
        room = action("join", nickname=f"Player {i}", version=VERSION)
    checkpoint(room, True)
    fast = poll(1, -1, room, full=True)
    slow = poll(2, -1, room, full=True)
    poll(1, fast, room, no_change=True)
    room = action("configure", slots=[{}] * 4, mode="ffa", theme=4, layout=0)
    checkpoint(room)
    poll(1, fast, room, drop=True)
    fast = poll(1, fast, room, full=True)  # A lost reply invalidates only seat 1.
    slow = poll(2, slow, room)
    room = action("start", theme=4, layout=0, skill=60)
    checkpoint(room)
    fast = poll(1, fast, room, full=True)
    for h in hosts:
        for invalid in (True, 1.5, "2", None, 2**53):
            try:
                h.call("input", 1, {"seq": invalid})
            except urllib.error.HTTPError as error:
                assert error.code == 400
                error.close()
            else:
                raise AssertionError(f"accepted invalid input sequence: {invalid!r}")
    # Leave the stream idle while the deterministic simulation moves forward.
    # At the next checkpoint reopen it, requiring a fresh complete baseline.
    room = steps(50)
    checkpoint(room, True)
    fast = poll(1, fast, room)
    slow = poll(2, slow, room, full=True)
    checkpoint(steps(1))
    action("input", 0, x=1, y=0)
    checkpoint(steps(1))
    action("input", 1, x=-1, y=0)
    room = steps(12)
    fast = poll(1, fast, room)
    stopped = room["state"]["players"][1]["x"]
    assert steps(3)["state"]["players"][1]["x"] == stopped
    for seat in (1, 2, 3):
        action("input", seat, bomb=True)
    paused = action("pause", paused=True)
    assert steps(8)["state"] == paused["state"]
    action("pause", paused=False)
    for _ in range(3):
        room = steps(62)
        assert room["state"]["result"], room["state"]["round"]
        if room["state"]["result"]["matchOver"]:
            break
        room = steps(100)
        for seat in (1, 2, 3):
            action("input", seat, bomb=True)
    assert room["state"]["result"]["matchOver"]
    for seat in range(4):
        room = action("rematch", seat)
    assert room["phase"] == "lobby"
    checkpoint(room, True)
    action("start", theme=2)
    steps(51)
    action("input", 1, x=-1, y=0)
    room = action("leave", 1)
    assert not room["state"]["players"][1]["alive"]
    checkpoint(room, True)
    for seat in (3, 2, 0):
        action("leave", seat)
    for trace in poll_traces.values():
        subprocess.run(
            ["node", ROOT / "tests/host/decode.mjs"],
            input="".join(json.dumps(entry) + "\n" for entry in trace), text=True, check=True,
        )
    for h in hosts:
        h.trace.seek(0)
        subprocess.run(
            ["node", ROOT / "tests/host/decode.mjs"], stdin=h.trace, check=True
        )
    print(
        f"PASS {count} paired HTTP responses, fixed-step match, three wins, rematch, disconnect, SSE and acknowledged HTTP polling"
    )
