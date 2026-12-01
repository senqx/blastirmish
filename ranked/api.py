"""Run behind a TLS reverse proxy: python3 -m ranked.api (single instance)."""

import json
import os
import secrets
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from .service import Ladder, Ranked, ROOT


def verify_play(code, config):
    # Only this server exchanges the one-use code. Never accept a client player ID.
    token = Request(
        "https://oauth2.googleapis.com/token",
        data=urlencode(
            {
                "client_id": config["PLAY_CLIENT_ID"],
                "client_secret": config["PLAY_CLIENT_SECRET"],
                "grant_type": "authorization_code",
                "redirect_uri": "",
                "code": code,
            }
        ).encode(),
    )
    with urlopen(token, timeout=8) as res:
        access = json.load(res)["access_token"]
    req = Request(
        "https://games.googleapis.com/games/v1/applications/"
        + config["PLAY_GAME_ID"]
        + "/verify",
        headers={"Authorization": "Bearer " + access},
    )
    with urlopen(req, timeout=8) as res:
        return json.load(res)["player_id"]


class Api:
    def __init__(self, ranked, config, verify=verify_play):
        self.ranked, self.config, self.verify = ranked, config, verify
        self.lock = threading.RLock()
        self.sessions = {}
        self.version = json.loads((ROOT / "src/ui/build.json").read_text())["version"]

    def request(self, path, payload, token):
        if path == "session":
            code = payload.get("code")
            if payload.get("version") != self.version:
                raise ValueError("Update Blastirmish to play ranked.")
            if not isinstance(code, str) or not 1 <= len(code) <= 4096:
                raise PermissionError("Sign in with Google Play Games.")
            try:
                play_id = self.verify(code, self.config)
                if not isinstance(play_id, str) or not play_id:
                    raise KeyError()
            except (HTTPError, URLError, TimeoutError, ValueError, KeyError) as err:
                raise PermissionError(
                    "Google Play Games sign-in could not be verified."
                ) from err
            with self.lock:
                player = self.ranked.ladder.account(play_id)
                for s, (p, exp) in list(self.sessions.items()):
                    if p == player or exp < time.monotonic():
                        del self.sessions[s]
                session = secrets.token_urlsafe(32)
                self.sessions[session] = (player, time.monotonic() + 86400)
                match = self.ranked.matches.get(self.ranked.place.get(player))
                return {
                    "token": session,
                    "profile": self.ranked.ladder.profile(player),
                    "rejoin": bool(
                        match
                        and match["room"].phase == "game"
                        and match["finished"] is None
                    ),
                }
        with self.lock:
            user = self.sessions.get(token)
            if not user or user[1] <= time.monotonic():
                raise PermissionError("Sign in with Google Play Games again.")
            if path == "profile":
                return self.ranked.ladder.profile(user[0])
            return self.ranked.command(user[0], path, payload)


def serve():
    config = {
        k: os.environ[k]
        for k in ("PLAY_GAME_ID", "PLAY_CLIENT_ID", "PLAY_CLIENT_SECRET", "RANKED_DB")
    }
    if not config["PLAY_GAME_ID"].isdigit():
        raise ValueError("Expected a numeric Play Games ID")
    api = Api(Ranked(Ladder(config["RANKED_DB"])), config)
    if not api.ranked.engine.is_file():
        raise SystemExit("Build the lan_engine target first.")

    class Handler(BaseHTTPRequestHandler):
        def do_OPTIONS(self):
            self.send_response(204)
            self.cors()
            self.end_headers()

        def cors(self):
            # Installed Capacitor Android origin. CORS is not an authentication mechanism.
            self.send_header("Access-Control-Allow-Origin", "https://localhost")
            self.send_header(
                "Access-Control-Allow-Headers", "Authorization, Content-Type"
            )
            self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")

        def do_POST(self):
            try:
                if not self.path.startswith("/ranked/"):
                    raise ValueError("Unknown endpoint.")
                size = int(self.headers.get("Content-Length", 0))
                if not 1 <= size <= 8192:
                    raise ValueError("Invalid request size.")
                data = json.loads(self.rfile.read(size))
                if not isinstance(data, dict):
                    raise ValueError("Invalid request.")
                out = api.request(
                    self.path[8:],
                    data,
                    self.headers.get("Authorization", "").removeprefix("Bearer "),
                )
                status = 200
            except PermissionError as e:
                status, out = 401, {"error": str(e)}
            except (ValueError, TypeError) as e:
                status, out = 400, {"error": str(e)}
            except Exception:
                status, out = 503, {"error": "Ranked service unavailable."}
            body = json.dumps(out, separators=(",", ":")).encode()
            self.send_response(status)
            self.cors()
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_request(self, *args):
            pass

    server = ThreadingHTTPServer(
        ("127.0.0.1", int(os.getenv("PORT", "19820"))), Handler
    )

    def tick():
        while True:
            time.sleep(0.05)
            with api.lock:
                api.ranked.tick()

    threading.Thread(target=tick, daemon=True).start()
    server.serve_forever()


if __name__ == "__main__":
    serve()
