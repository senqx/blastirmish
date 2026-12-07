"""Controlled clock for the real Python HTTP handler, driven only through stdin."""

import sys
import threading
import time
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from scripts import arena_room, serve_lan

now = 1000.0
clock = SimpleNamespace(monotonic=lambda: now, sleep=time.sleep)
serve_lan.time = arena_room.time = clock
serve_lan.secrets.randbits = lambda bits: 7823
room = serve_lan.ROOM = serve_lan.LanRoom(Path(sys.argv[1]))
server = serve_lan.ThreadingHTTPServer(
    ("127.0.0.1", int(sys.argv[2])), serve_lan.Handler
)
threading.Thread(target=server.serve_forever, daemon=True).start()
try:
    for line in sys.stdin:
        dt = float(line)
        assert 0 < dt <= 0.1
        with serve_lan.LOCK:
            now += dt
            room.tick(now, dt)
        print("ok", flush=True)
finally:
    server.shutdown()
    if room.engine:
        room.engine.terminate()
        room.engine.wait()
