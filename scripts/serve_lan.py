#!/usr/bin/env python3
"""One guest LAN room, static game assets and an authoritative native engine."""
import argparse, json, secrets, subprocess, threading, time, socket, ipaddress
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

ROOT = Path(__file__).resolve().parents[1]
VERSION = json.loads((ROOT / "dist/app/build.json").read_text())["version"]
LOCK = threading.RLock()
ROUND_INTRO = 3.0  # Seconds of "3, 2, 1" before each round, matching offline play.
# Seconds from a round result to the next round: celebration, then a countdown.
ROUND_BREAK = 6.8


def unique_name(name, slots):
    """Same-name rule: the first player keeps a name; a later one (ignoring
    case, including bot names) gets " 2", " 3", ... within 20 characters."""
    taken = {f"bot {i}" for i in range(1, 4)}
    taken |= {s["name"].lower() for s in slots if s and s.get("name")}
    candidate, number = name, 2
    while candidate.lower() in taken:
        suffix = f" {number}"
        candidate = name[: 20 - len(suffix)] + suffix
        number += 1
    return candidate


class Room:
    def __init__(self, engine):
        self.engine_path = engine
        self.engine = None
        self.chairs = list(range(4))
        self.swap = None
        self.room_id = secrets.token_hex(8)
        self.clients = {}
        self.leader = None
        self.slots = [None] * 4
        self.mode = "ffa"
        self.theme = 0
        self.layout = 0
        self.skill = 60
        self.phase = "lobby"
        self.state = None
        self.revision = 0
        self.paused = False
        self.starts_at = 0.0
        self.countdown_left = 0.0
        self.result_at = None

    def command(self, text):
        if self.engine is None:
            self.engine = subprocess.Popen(
                [str(self.engine_path)],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                text=True,
                bufsize=1,
            )
        self.engine.stdin.write(text + "\n")
        self.engine.stdin.flush()
        reply = json.loads(self.engine.stdout.readline())
        self.state = reply["state"]
        return reply["ok"]

    def snapshot(self):
        return {
            "leader": self.leader,
            "phase": self.phase,
            "slots": self.slots,
            "chairs": self.chairs,
            "swap": self.swap,
            "mode": self.mode,
            "theme": self.theme,
            "layout": self.layout,
            "skill": self.skill,
            "state": self.state,
            "paused": self.paused,
            "countdown": round(max(0.0, self.starts_at - time.monotonic()), 2),
            "nextRoundIn": (
                round(max(0.0, self.result_at + ROUND_BREAK - time.monotonic()), 2)
                if self.result_at is not None
                else 0
            ),
            "revision": self.revision,
        }

    def choose_chair(self, seat, data):
        if self.phase != "lobby" or self.mode != "teams" or data.get("revision") != self.revision:
            raise ValueError("The lineup changed. Choose a seat again.")
        action = data.get("action")
        if action == "choose":
            target = data.get("target")
            if self.swap or type(target) is not int or target not in range(4) or target == seat:
                raise ValueError("This seat is unavailable.")
            other = self.slots[target]
            if other and other["kind"] == "human":
                if other["team"] == self.slots[seat]["team"]:
                    raise ValueError("Choose an opponent.")
                self.swap = {"from": seat, "to": target}
                return
        elif self.swap and ((self.swap["to"] == seat and action in ("accept", "decline")) or
                            (self.swap["from"] == seat and action == "cancel")):
            target = self.swap["from"]
            self.swap = None
            if action != "accept":
                return
        else:
            raise ValueError("This request is no longer available.")
        self.chairs[seat], self.chairs[target] = self.chairs[target], self.chairs[seat]
        for i in (seat, target):
            if self.slots[i]:
                self.slots[i]["team"] = int(self.chairs[i] in (1, 2))

    def begin_round(self):
        self.starts_at = time.monotonic() + ROUND_INTRO
        self.result_at = None

    def enough_players(self):
        return sum(s is not None for s in self.slots) >= (
            4 if self.mode == "teams" else 2
        )

    def advance(self, now, elapsed):
        """Start the next round automatically once the result has been shown."""
        result = self.state and self.state["result"]
        if self.phase != "game" or not result or result["matchOver"]:
            return
        if self.result_at is None:
            self.result_at = now
        elif self.paused:
            self.result_at += elapsed
        elif now >= self.result_at + ROUND_BREAK:
            if self.enough_players():
                self.command("next")
                self.begin_round()
            else:
                self.phase = "lobby"
            self.revision += 1

    def set_paused(self, paused):
        # Freeze the round countdown while paused.
        now = time.monotonic()
        if paused and not self.paused:
            self.countdown_left = max(0.0, self.starts_at - now)
        elif self.paused and not paused:
            self.starts_at = now + self.countdown_left
        self.paused = paused

    def config(self):
        active = sum(
            1 << i
            for i, s in enumerate(self.slots)
            if s and s["kind"] in ("human", "bot")
        )
        bots = sum(1 << i for i, s in enumerate(self.slots) if s and s["kind"] == "bot")
        teams = (
            sum(1 << i for i, s in enumerate(self.slots) if s and s["team"] == 1)
            if self.mode == "teams"
            else -1
        )
        count = active.bit_count()
        if count < 2:
            raise ValueError("A match needs at least two participants.")
        if self.mode == "teams" and (count != 4 or teams.bit_count() != 2):
            raise ValueError("Teams need two participants on each side.")
        return active, bots, teams

    def leave(self, token):
        client = self.clients.pop(token, None)
        if not client:
            return
        seat = client["seat"]
        if self.phase == "game":
            self.command(f"out {seat}")
        self.swap = None
        self.slots[seat] = None
        if seat == self.leader:
            self.leader = min((c["seat"] for c in self.clients.values()), default=None)
        if not self.clients:
            if self.engine is not None:
                self.engine.terminate()
                self.engine.wait(timeout=3)
                self.engine = None
            self.phase = "lobby"
            self.slots = [None] * 4
            self.state = None
            self.leader = None
            self.chairs = list(range(4))
            self.mode = "ffa"
            self.paused = False
        self.revision += 1

    def ticker(self):
        previous = time.monotonic()
        while True:
            time.sleep(0.05)
            now = time.monotonic()
            with LOCK:
                for token, c in list(self.clients.items()):
                    if now - c["seen"] > 8:
                        print(f'LAN timeout: seat {c["seat"]}', flush=True)
                        self.leave(token)
                if (
                    self.phase == "game"
                    and not self.paused
                    and now >= self.starts_at
                    and self.state
                    and not self.state["result"]
                ):
                    self.command(f"tick {min(.1,now-previous)}")
                self.advance(now, now - previous)
            previous = now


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
            self.response(200, {"version": VERSION})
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
        try:
            while True:
                with LOCK:
                    if token not in ROOM.clients:
                        break
                    data = ROOM.snapshot()
                self.wfile.write(("data: " + json.dumps(data) + "\n\n").encode())
                self.wfile.flush()
                time.sleep(0.05 if data["phase"] == "game" else 0.3)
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
                seat = client["seat"]
                host = seat == ROOM.leader
                if path == "/api/leave":
                    ROOM.leave(token)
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
                        ROOM.command(f"move {seat} {x} {y}")
                        # Nobody can place bombs before the countdown's "GO!".
                        if data.get("bomb") and time.monotonic() >= ROOM.starts_at:
                            ROOM.command(f"bomb {seat}")
                elif not host:
                    raise ValueError("Only the host can change the lobby or match.")
                elif path == "/api/offline":
                    if ROOM.phase != "lobby" or len(ROOM.clients) != 1:
                        raise ValueError("A player has joined. Stay on LAN until they leave.")
                    ROOM.leave(token)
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
                    ROOM.swap = None
                    ROOM.chairs = chairs
                    ROOM.slots = updated
                    ROOM.mode = mode
                    ROOM.skill = skill
                    ROOM.revision += 1
                elif path == "/api/start":
                    if ROOM.phase != "lobby":
                        raise ValueError("A match is already running.")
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
                    ROOM.phase = "game"
                    ROOM.paused = False
                    ROOM.begin_round()
                    ROOM.revision += 1
                elif path == "/api/lobby":
                    # Rounds continue automatically; a finished match returns to the lobby.
                    if not ROOM.state or not (ROOM.state["result"] or {}).get(
                        "matchOver"
                    ):
                        raise ValueError("The match is still running.")
                    ROOM.phase = "lobby"
                    ROOM.paused = False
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
    args = parser.parse_args()
    engine = ROOT / "build-native/lan_engine"
    if not engine.exists():
        raise SystemExit(
            "Build first: cmake -S . -B build-native -DCMAKE_BUILD_TYPE=Release && cmake --build build-native -j2"
        )
    ROOM = Room(engine)
    threading.Thread(target=ROOM.ticker, daemon=True).start()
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
