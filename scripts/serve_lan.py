#!/usr/bin/env python3
"""One guest LAN room, static game assets and an authoritative native engine."""
import argparse, math, json, secrets, threading, time, socket, ipaddress
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

ROOT = Path(__file__).resolve().parents[1]
VERSION = json.loads((ROOT / "dist/app/build.json").read_text())["version"]
if __package__:
    from .arena_room import Room, unique_name
    from .room_frame import poll_frame, room_frame
else:
    from arena_room import Room, unique_name
    from room_frame import poll_frame, room_frame

LOCK = threading.RLock()

class LanRoom(Room):
    def __init__(self, engine):
        super().__init__(engine)
        self.departed = set()
        self.vote_end = None
        self.votes = set()
        self.close_reason = None

    def end_vote(self, phase, reason=None):
        self.phase = phase
        self.close_reason = reason
        self.votes.clear()
        self.vote_end = None
        self.state = None
        self.paused = False
        self.result_at = None
        self.revision += 1

    def advance(self, now, elapsed):
        if self.phase == "game" and self.state and (self.state["result"] or {}).get("matchOver"):
            if self.vote_end is None:
                self.vote_end = now + 22
            elif now >= self.vote_end:
                self.end_vote("closed", "Rematch timed out.")
            return
        super().advance(now, elapsed)

    def vote(self, seat):
        if self.phase != "game" or not self.state or not (self.state["result"] or {}).get("matchOver"):
            raise ValueError("Rematch is unavailable.")
        now = time.monotonic()
        self.advance(now, 0)
        if self.vote_end is None:
            raise ValueError("Rematch is unavailable.")
        self.votes.add(seat)
        if all(c["seat"] in self.votes for c in self.clients.values()):
            self.end_vote("lobby")
        else:
            self.revision += 1

    def leave(self, token):
        if token in self.clients and self.phase == "game":
            seat = self.clients[token]["seat"]
            self.departed.add(seat)
            if self.state and (self.state["result"] or {}).get("matchOver"):
                self.end_vote("closed", self.slots[seat]["name"] + " left the rematch.")
        super().leave(token)
        if not self.clients:
            self.close_reason = None
    def snapshot(self):
        room = super().snapshot()
        now = time.monotonic()
        links = ["Left" if self.phase == "game" and i in self.departed else None for i in range(4)]
        for c in self.clients.values():
            age = now - c["seen"]
            links[c["seat"]] = ("Disconnected" if age > 8 else "Away" if c.get("away")
                else "Reconnecting" if age > 4 else f'{c["ms"]} ms' if "ms" in c else "Measuring")
        vote = None if self.vote_end is None else {
            "yes": sorted(self.votes), "left": max(0, math.ceil(self.vote_end - now))}
        return {**room, "links": links, "rematch": vote, "closeReason": self.close_reason}

    def ticker(self, timing_log=None):
        previous = time.monotonic()
        while True:
            time.sleep(0.05)
            with LOCK:
                now = time.monotonic()
                self.tick(now, now - previous)
            if timing_log is not None:
                print(now - previous, file=timing_log, flush=True)
            previous = now

    def tick(self, now, elapsed):
        abandoned = all(now - c["seen"] > 90 for c in self.clients.values())
        for token, c in list(self.clients.items()):
            if self.phase == "game" and c.get("moving") and now - c["input_at"] > 0.55:
                self.command(f'move {c["seat"]} 0 0')
                c["moving"] = False
            if now - c["seen"] > 90 and (self.phase != "game" or abandoned):
                print(f'LAN timeout: seat {c["seat"]}', flush=True)
                self.leave(token)
        if (
            self.phase == "game"
            and not self.paused
            and now >= self.starts_at
            and self.state
            and not self.state["result"]
        ):
            self.command(f"tick {min(.1,elapsed)}")
        self.advance(now, elapsed)


DISCOVERY_PORT = 37088
DISCOVERY_QUERY = b"BLASTIRMISH_DISCOVERY_V1 "


def announcement(port):
    with LOCK:
        if not ROOM.clients or ROOM.phase != "lobby" or all(ROOM.slots):
            return None
        leader = ROOM.slots[ROOM.leader]
        return {
            "id": ROOM.room_id,
            "version": VERSION,
            "name": f"{leader['name']}'s lobby",
            "port": port,
            "players": sum(s is not None for s in ROOM.slots),
            "mode": ROOM.mode,
        }


def discovery_listener(port):
    try:
        listener = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        listener.bind(("", DISCOVERY_PORT))
    except OSError:
        return
    while True:
        try:
            message, address = listener.recvfrom(256)
            if not message.startswith(DISCOVERY_QUERY):
                continue
            nonce = message[len(DISCOVERY_QUERY) :].decode("ascii")
            if len(nonce) != 16:
                continue
            reply = announcement(port)
            if reply:
                listener.sendto(json.dumps({"nonce": nonce, **reply}).encode(), address)
        except (OSError, UnicodeError):
            continue


def discover_lobbies(port):
    found = {}
    own = announcement(port)
    if own:
        found[own["id"]] = {**own, "url": f"http://127.0.0.1:{port}"}
    nonce = secrets.token_hex(8)
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        probe.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
        probe.settimeout(0.2)
        for target in ["255.255.255.255", "127.0.0.1"]:
            try:
                probe.sendto(DISCOVERY_QUERY + nonce.encode(), (target, DISCOVERY_PORT))
            except OSError:
                pass
        deadline = time.monotonic() + 1.2
        while time.monotonic() < deadline:
            try:
                raw, address = probe.recvfrom(2048)
                reply = json.loads(raw)
                ip = ipaddress.ip_address(address[0])
                if reply.get("nonce") != nonce or not (ip.is_private or ip.is_loopback):
                    continue
                remote_port = int(reply["port"])
                players = int(reply["players"])
                if not 1 <= remote_port <= 65535 or not 1 <= players <= 4:
                    continue
                url = f"http://{ip}:{remote_port}"
                if own and reply.get("id") == own["id"]:
                    continue
                found[str(reply.get("id", url))[:80]] = {
                    "url": url,
                    "name": str(reply["name"])[:60],
                    "version": reply.get("version"),
                    "players": players,
                    "mode": reply.get("mode", "ffa"),
                }
            except (OSError, ValueError, KeyError, TypeError):
                continue
    return list(found.values())


def local_addresses(port):
    addresses = []
    try:
        import fcntl, struct

        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            for _, name in socket.if_nameindex():
                try:
                    ip = socket.inet_ntoa(
                        fcntl.ioctl(
                            probe.fileno(),
                            0x8915,
                            struct.pack("256s", name[:15].encode()),
                        )[20:24]
                    )
                    if not ip.startswith("127."):
                        addresses.append(f"http://{ip}:{port}")
                except OSError:
                    pass
    except ImportError:
        pass
    return addresses or [f"http://127.0.0.1:{port}"]


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT / "dist/app"), **kwargs)

    def log_message(self, *args):
        pass

    def response(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        if self.path == "/api/version":
            self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/api/version":
            self.response(200, {"version": VERSION, "id": ROOM.room_id})
            return
        if url.path == "/api/info":
            self.response(
                200,
                {
                    "lan": True,
                    "name": "Blastirmish LAN",
                    "addresses": local_addresses(self.server.server_port),
                    "engineRunning": ROOM.engine is not None,
                },
            )
            return
        if url.path == "/api/discover":
            servers = discover_lobbies(self.server.server_port)
            # The current host is reachable at the address the visitor already opened.
            for entry in servers:
                if entry["url"] == f"http://127.0.0.1:{self.server.server_port}":
                    entry["url"] = f'http://{self.headers.get("Host")}'
            self.response(200, {"servers": servers})
            return
        if url.path != "/api/events":
            try:
                return super().do_GET()
            except (BrokenPipeError, ConnectionResetError):
                return
        token = parse_qs(url.query).get("token", [""])[0]
        with LOCK:
            if token not in ROOM.clients:
                self.response(401, {"error": "Join the lobby first."})
                return
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        # SSE is an ordered TCP stream: each connection owns its baseline.
        # A reconnect starts with a full snapshot; subsequent events carry only
        # changed room fields, player fields and terrain cells.
        baseline = {}
        heartbeat_at = time.monotonic()
        try:
            while True:
                with LOCK:
                    if token not in ROOM.clients:
                        break
                    room = ROOM.snapshot()
                    # Snapshot and advance this connection's baseline while the
                    # room lock protects mutable lobby metadata and engine state.
                    packet = room_frame(baseline, room)
                now = time.monotonic()
                if packet is not None:
                    self.wfile.write(("data: " + json.dumps(packet, separators=(",", ":")) + "\n\n").encode())
                    self.wfile.flush()
                    heartbeat_at = now
                elif now - heartbeat_at >= 15:
                    # SSE comments keep intermediaries from timing out idle rooms
                    # without dispatching redundant application-level frames.
                    self.wfile.write(b": keepalive\n\n")
                    self.wfile.flush()
                    heartbeat_at = now
                time.sleep(0.05 if room["phase"] == "game" else 0.3)
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            pass
        # Explicit leave and missed heartbeats own seat lifetime. A closed
        # snapshot stream alone does not mean the player has disconnected.

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length < 1 or length > 8192:
                raise ValueError("Invalid request size.")
            # Same-origin HTTP requests only; LAN guests use the page served here.
            origin = self.headers.get("Origin")
            if origin and urlparse(origin).netloc != self.headers.get("Host"):
                raise ValueError("Use the game page served by this host.")
            data = json.loads(self.rfile.read(length))
            path = urlparse(self.path).path
            if not isinstance(data, dict):
                raise ValueError("Invalid request body.")
            with LOCK:
                if path == "/api/join":
                    if data.get("version") != VERSION:
                        client = str(data.get("version") or "0").split(".")
                        required = tuple(map(int, VERSION.split(".")))
                        older = len(client) <= 3 and all(n.isascii() and n.isdigit() and len(n) <= 6 for n in client) and tuple(map(int, client)) < required
                        self.response(409, {"error": "This lobby uses a newer version. Please update your game to connect." if older else f"This lobby requires Blastirmish {VERSION}. Update the host or use a matching build."})
                        return
                    name = str(data.get("nickname", "")).strip()[:20]
                    if not name:
                        raise ValueError("Enter a nickname.")
                    intent = data.get("intent")
                    if intent == "create" and ROOM.clients:
                        raise ValueError("A lobby is already open here. Use Connect to join it.")
                    if intent == "join" and not ROOM.clients:
                        raise ValueError("This lobby is no longer open.")
                    if ROOM.phase != "lobby":
                        raise ValueError("This room is already playing or has closed.")
                    seat = next(
                        (i for i, s in enumerate(ROOM.slots) if s is None), None
                    )
                    if seat is None:
                        raise ValueError(
                            "This room is full. The host can remove a bot to free a slot."
                        )
                    name = unique_name(name, ROOM.slots)
                    if ROOM.leader is None:
                        ROOM.leader = seat
                    token = secrets.token_urlsafe(24)
                    ROOM.clients[token] = {"seat": seat, "seen": time.monotonic()}
                    ROOM.slots[seat] = {
                        "kind": "human",
                        "name": name,
                        "team": int(ROOM.chairs[seat] in (1, 2)),
                    }
                    ROOM.revision += 1
                    self.response(
                        200, {"token": token, "seat": seat, "poll": data.get("poll") is True, "room": ROOM.snapshot()}
                    )
                    return
                token = self.headers.get("Authorization", "").removeprefix("Bearer ")
                client = ROOM.clients.get(token)
                if not client:
                    self.response(401, {"error": "Your lobby session ended."})
                    return
                client["seen"] = time.monotonic()
                if path in ("/api/ping", "/api/state"):
                    if type(data.get("away")) is bool:
                        client["away"] = data["away"]
                    ms = data.get("ms")
                    if type(ms) is int and 0 <= ms <= 9999:
                        client["ms"] = ms
                seat = client["seat"]
                host = seat == ROOM.leader
                if path == "/api/leave":
                    ROOM.leave(token)
                elif path == "/api/ping" and "away" in data:
                    self.response(200, {})
                    return
                elif path == "/api/state" and "ack" in data:
                    peer = client.setdefault("poll_peer", {})
                    self.response(200, poll_frame(peer, data["ack"], ROOM.snapshot()))
                    return
                elif path in ("/api/ping", "/api/state"):
                    pass
                elif path == "/api/chairs":
                    ROOM.choose_chair(seat, data)
                    ROOM.revision += 1
                elif path == "/api/input":
                    if ROOM.phase == "game" and not ROOM.paused:
                        x = int(data.get("x", 0))
                        y = int(data.get("y", 0))
                        if x not in (-1, 0, 1) or y not in (-1, 0, 1):
                            raise ValueError("Invalid movement.")
                        if "round" in data and data["round"] != ROOM.state["round"]:
                            self.response(200, {})
                            return
                        seq = data.get("seq", client.get("move_seq", 0) + 1)
                        if type(seq) is not int or not 0 < seq < 2**53:
                            raise ValueError("Invalid input sequence.")
                        if seq > client.get("move_seq", 0):
                            client.update(move_seq=seq, input_at=time.monotonic(), moving=bool(x or y))
                            ROOM.command(f"move {seat} {x} {y}")
                        # Nobody can place bombs before the countdown's "GO!".
                        if data.get("bomb") and seq > client.get("bomb_seq", 0) and time.monotonic() >= ROOM.starts_at:
                            client["bomb_seq"] = seq
                            ROOM.command(f"bomb {seat}")
                    if "seq" in data:
                        self.response(200, {})
                        return
                elif path == "/api/rematch":
                    ROOM.vote(seat)
                elif not host:
                    raise ValueError("Only the host can change the lobby or match.")
                elif path == "/api/offline":
                    if ROOM.phase != "lobby" or any(t != token and time.monotonic() - peer["seen"] <= 8 for t, peer in ROOM.clients.items()):
                        raise ValueError("A player has joined. Stay on LAN until they leave.")
                    for t in list(ROOM.clients):
                        ROOM.leave(t)
                elif path == "/api/leader":
                    if ROOM.phase != "lobby":
                        raise ValueError("Leadership can only change in the lobby.")
                    target = int(data.get("seat", -1))
                    if target not in range(4) or not any(
                        c["seat"] == target for c in ROOM.clients.values()
                    ):
                        raise ValueError(
                            "Choose a connected human player, never a bot."
                        )
                    ROOM.leader = target
                    ROOM.revision += 1
                elif path == "/api/configure":
                    if ROOM.phase != "lobby":
                        raise ValueError(
                            "Return to the lobby before changing the lineup."
                        )
                    requested = data.get("slots", [])
                    if len(requested) != 4:
                        raise ValueError("Four slots are required.")
                    mode = data.get("mode", "ffa")
                    if mode not in ("ffa", "teams"):
                        raise ValueError("Invalid game mode.")
                    chairs = data.get("chairs") if len(ROOM.clients) == 1 else None
                    if (not isinstance(chairs, list) or len(chairs) != 4 or
                        not all(type(i) is int for i in chairs) or sorted(chairs) != list(range(4))):
                        chairs = ROOM.chairs
                    updated = []
                    for i, s in enumerate(requested):
                        if not isinstance(s, dict):
                            raise ValueError("Invalid slot.")
                        team = int(s.get("team", 0))
                        if team not in (0, 1):
                            raise ValueError("Invalid team.")
                        team = int(chairs[i] in (1, 2))
                        if ROOM.slots[i] and ROOM.slots[i]["kind"] == "human":
                            updated.append({**ROOM.slots[i], "team": team})
                        else:
                            updated.append(
                                {"kind": "bot", "name": f"Bot {i}", "team": team}
                                if s.get("kind") == "bot"
                                else None
                            )
                    skill = int(data.get("skill", ROOM.skill))
                    if skill not in range(111):
                        raise ValueError("Invalid bot skill.")
                    theme, layout = data.get("theme", ROOM.theme), data.get("layout", ROOM.layout)
                    if type(theme) is not int or theme not in range(6) or type(layout) is not int or layout not in range(2):
                        raise ValueError("Invalid arena settings.")
                    ROOM.theme, ROOM.layout = theme, layout
                    ROOM.swap = None
                    ROOM.chairs = chairs
                    ROOM.slots = updated
                    ROOM.mode = mode
                    ROOM.skill = skill
                    ROOM.revision += 1
                elif path == "/api/start":
                    if ROOM.phase != "lobby":
                        raise ValueError("A match is already running.")
                    if len(ROOM.clients) < 2:
                        raise ValueError("The guest left. Start again to play offline.")
                    theme = int(data.get("theme", 0))
                    layout = int(data.get("layout", 0))
                    skill = int(data.get("skill", ROOM.skill))
                    if (
                        theme not in range(6)
                        or layout not in range(2)
                        or skill not in range(111)
                    ):
                        raise ValueError("Invalid arena settings.")
                    active, bots, teams = ROOM.config()
                    if not ROOM.command(
                        f'start {secrets.randbits(32)} {theme} {layout} {skill} {active} {bots} {teams} {int(bool(data.get("gemTrial",False)))}'
                    ):
                        raise ValueError("Invalid match configuration.")
                    ROOM.theme = theme
                    ROOM.layout = layout
                    ROOM.skill = skill
                    ROOM.swap = None
                    ROOM.departed.clear()
                    ROOM.phase = "game"
                    ROOM.paused = False
                    ROOM.begin_round()
                    ROOM.revision += 1
                elif path == "/api/pause":
                    ROOM.set_paused(bool(data.get("paused")))
                    ROOM.revision += 1
                else:
                    raise ValueError("Unknown request.")
                self.response(200, {"room": ROOM.snapshot()})
        except (ValueError, TypeError, KeyError, json.JSONDecodeError) as e:
            self.response(400, {"error": str(e)})
        except (BrokenPipeError, OSError) as e:
            self.response(503, {"error": "The host engine is unavailable."})


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=18810)
    parser.add_argument("--bind", default="0.0.0.0")
    parser.add_argument("--engine", type=Path, default=ROOT / "build-native/lan_engine")
    parser.add_argument("--tick-log", type=argparse.FileType("w"), help="record tick intervals in seconds")
    args = parser.parse_args()
    engine = args.engine
    if not engine.exists():
        raise SystemExit(
            "Build first: cmake -S . -B build-native -DCMAKE_BUILD_TYPE=Release && cmake --build build-native -j2"
        )
    ROOM = LanRoom(engine)
    threading.Thread(target=ROOM.ticker, args=(args.tick_log,), daemon=True).start()
    threading.Thread(target=discovery_listener, args=(args.port,), daemon=True).start()
    server = ThreadingHTTPServer((args.bind, args.port), Handler)
    server.daemon_threads = True
    print(
        f"Blastirmish LAN: http://localhost:{args.port} — friends open http://<your-local-IP>:{args.port}",
        flush=True,
    )
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        if ROOM.engine is not None:
            ROOM.engine.terminate()
