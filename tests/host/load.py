"""Linux loopback comparison. Run after building dist/app and the native host."""

import argparse
from contextlib import ExitStack
import json
import math
import os
from pathlib import Path
import signal
import socket
import statistics
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[2]
VERSION = json.loads((ROOT / "dist/app/build.json").read_text())["version"]
parser = argparse.ArgumentParser()
parser.add_argument("build", type=Path)
parser.add_argument("--port", type=int, default=19850)
args = parser.parse_args()


def resources(pid):
    proc = Path(f"/proc/{pid}")
    children = (proc / f"task/{pid}/children").read_text().split()
    counts = dict(cpu_ticks=0, rss_kib=0, threads=0, sockets=0, children=len(children))
    for process in [proc, *(Path("/proc") / child for child in children)]:
        stat = (process / "stat").read_text().split()
        counts["cpu_ticks"] += int(stat[13]) + int(stat[14])
        for line in (process / "status").read_text().splitlines():
            if line.startswith("VmRSS:"):
                counts["rss_kib"] += int(line.split()[1])
            if line.startswith("Threads:"):
                counts["threads"] += int(line.split()[1])
        for fd in (process / "fd").iterdir():
            try:
                counts["sockets"] += os.readlink(fd).startswith("socket:")
            except FileNotFoundError:
                pass
    return counts


def trial(kind, port):
    url = f"http://127.0.0.1:{port}/api/"
    command = (
        [
            sys.executable,
            "scripts/serve_lan.py",
            "--bind",
            "127.0.0.1",
            "--port",
            str(port),
            "--engine",
            args.build / "lan_engine",
        ]
        if kind == "python"
        else [args.build / "tools/lan/prototype/native_host", "dist/app", str(port)]
    )
    timing = tempfile.NamedTemporaryFile(mode="r")
    command.extend(["--tick-log", timing.name])
    process = subprocess.Popen(
        command, cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
    )

    def call(action, token="", **data):
        request = urllib.request.Request(
            url + action,
            json.dumps(data).encode(),
            {"Content-Type": "application/json", "Authorization": "Bearer " + token},
        )
        with urllib.request.urlopen(request, timeout=4) as response:
            return json.load(response)

    def stream(token):
        return urllib.request.urlopen(url + "events?token=" + token, timeout=5)

    try:
        for _ in range(100):
            if process.poll() is not None:
                raise RuntimeError(command)
            try:
                with urllib.request.urlopen(url + "version", timeout=1):
                    break
            except OSError:
                time.sleep(0.05)
        before = resources(process.pid)
        times = []
        gaps = []
        recoveries = []
        cycles = []
        queued_bytes = []
        active_cpu_ms = []
        for cycle in range(4):
            tokens = [
                call("join", nickname=f"P{i}", version=VERSION)["token"]
                for i in range(4)
            ]
            call("start", tokens[0])
            with ExitStack() as stack:
                streams = [stack.enter_context(stream(token)) for token in tokens[:3]]
                slow = stack.enter_context(socket.socket())
                slow.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 1024)
                slow.settimeout(5)
                slow.connect(("127.0.0.1", port))
                slow.sendall(
                    f"GET /api/events?token={tokens[3]} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n".encode()
                )
                cpu_before = resources(process.pid)["cpu_ticks"]

                def read(connection, arrivals):
                    for line in connection:
                        if line.startswith(b"data:"):
                            arrivals.append(time.monotonic())

                arrivals = [[], [], []]
                readers = [
                    threading.Thread(target=read, args=(s, a))
                    for s, a in zip(streams, arrivals)
                ]
                for reader in readers:
                    reader.start()
                # The fourth connection stays subscribed without consuming events.
                time.sleep(3.2)
                for i in range(16):
                    start = time.monotonic()
                    call(
                        "input",
                        tokens[i % 4],
                        x=(1 if i % 8 < 4 else -1),
                        y=0,
                        seq=i + 1,
                    )
                    times.append((time.monotonic() - start) * 1000)
                    time.sleep(0.055)
                endpoints = [f"0100007F:{p:04X}" for p in (port, slow.getsockname()[1])]
                rows = [
                    line.split()
                    for line in Path("/proc/net/tcp").read_text().splitlines()[1:]
                ]
                row = next(row for row in rows if row[1:3] == endpoints)
                queued_bytes.append(int(row[4].split(":")[0], 16))
                active_cpu_ms.append(
                    (resources(process.pid)["cpu_ticks"] - cpu_before)
                    * 1000
                    / os.sysconf("SC_CLK_TCK")
                )
                if cycle == 0:
                    engine_pid = (
                        int(
                            Path(f"/proc/{process.pid}/task/{process.pid}/children")
                            .read_text()
                            .split()[0]
                        )
                        if kind == "python"
                        else process.pid
                    )
                    os.kill(engine_pid, signal.SIGSTOP)
                    resume = threading.Timer(0.2, os.kill, (engine_pid, signal.SIGCONT))
                    resume.start()
                    try:
                        start = time.monotonic()
                        call("input", tokens[0], x=0, y=0)
                        stall_ms = (time.monotonic() - start) * 1000
                    finally:
                        resume.join()
                start = time.monotonic()
                with stream(tokens[3]) as recovered:
                    packet = next(
                        json.loads(line[5:])
                        for line in recovered
                        if line.startswith(b"data:")
                    )
                    assert packet["frame"] == 1 and packet["room"]["state"]
                recoveries.append((time.monotonic() - start) * 1000)
                for token in reversed(tokens):
                    call("leave", token)
                for reader in readers:
                    reader.join(3)
                    assert not reader.is_alive()
                for series in arrivals:
                    assert len(series) > 10
                    gaps.extend((b - a) * 1000 for a, b in zip(series, series[1:]))
            time.sleep(0.4)
            cycles.append(resources(process.pid))
        ordered = sorted(times)
        ticks = sorted(float(line) * 1000 for line in timing)
        print(
            json.dumps(
                dict(
                    host=kind,
                    samples=len(times),
                    input_p50_ms=statistics.median(times),
                    input_p95_ms=ordered[math.ceil(0.95 * len(times)) - 1],
                    input_max_ms=max(times),
                    reconnect_max_ms=max(recoveries),
                    engine_stall_input_ms=stall_ms,
                    healthy_sse_max_gap_ms=max(gaps),
                    tick_p95_ms=ticks[math.ceil(0.95 * len(ticks)) - 1],
                    tick_max_ms=max(ticks),
                    slow_reader_send_queue_bytes=queued_bytes,
                    active_cpu_ms=active_cpu_ms,
                    baseline=before,
                    after_cycles=cycles,
                )
            ),
            flush=True,
        )
    finally:
        process.terminate()
        process.wait(timeout=5)
        timing.close()


for index, implementation in enumerate(("python", "native", "native", "python")):
    trial(implementation, args.port + index)
