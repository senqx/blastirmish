"""Single-process ranked coordinator. All methods run under the API's state lock."""

import json
import secrets
import sqlite3
import time
from pathlib import Path

from scripts.arena_room import Room, unique_name

ROOT = Path(__file__).resolve().parents[1]
MODES = ("ffa", "teams")
VETO_SECONDS = 10
TEAM = (0, 1, 1, 0)


def changes(ratings, scores, mode):
    """Average pairwise Elo for FFA; team mean Elo and shared result for pairs."""

    def delta(a, b, score_a, score_b):
        observed = 1 if score_a > score_b else 0.5 if score_a == score_b else 0
        return 32 * (observed - 1 / (1 + 10 ** ((b - a) / 400)))

    if mode == "teams":
        a, b = (
            sum(ratings[i] for i in range(4) if TEAM[i] == team) / 2 for team in (0, 1)
        )
        d = delta(a, b, scores[0], scores[1])
        return [d, -d, -d, d]
    return [
        sum(delta(r, ratings[j], scores[i], scores[j]) for j in range(4) if j != i) / 3
        for i, r in enumerate(ratings)
    ]


class Ladder:
    def __init__(self, path):
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.db.executescript("""
          CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY, play_id TEXT UNIQUE NOT NULL);
          CREATE TABLE IF NOT EXISTS ladder(id TEXT, mode TEXT, rating REAL NOT NULL,
            played INTEGER NOT NULL, PRIMARY KEY(id,mode));
          CREATE TABLE IF NOT EXISTS abandons(match TEXT, player TEXT, until REAL,
            PRIMARY KEY(match,player));
          CREATE TABLE IF NOT EXISTS results(match TEXT PRIMARY KEY, summary TEXT NOT NULL);
        """)

    def account(self, play_id):
        with self.db:
            self.db.execute(
                "INSERT OR IGNORE INTO accounts VALUES(?,?)",
                (secrets.token_hex(16), play_id),
            )
            return self.db.execute(
                "SELECT id FROM accounts WHERE play_id=?", (play_id,)
            ).fetchone()[0]

    def rating(self, player, mode):
        return self.db.execute(
            "SELECT rating,played FROM ladder WHERE id=? AND mode=?", (player, mode)
        ).fetchone() or (1000.0, 0)

    def abandon(self, match, player, mode):
        with self.db:
            new = self.db.execute(
                "INSERT OR IGNORE INTO abandons VALUES(?,?,?)",
                (match, player, time.time() + 300),
            ).rowcount
            if new:
                r, n = self.rating(player, mode)
                self.db.execute(
                    "INSERT OR REPLACE INTO ladder VALUES(?,?,?,?)",
                    (player, mode, r - 16, n),
                )

    def cooling(self, player):
        return (
            self.db.execute(
                "SELECT 1 FROM abandons WHERE player=? AND until>? LIMIT 1",
                (player, time.time()),
            ).fetchone()
            is not None
        )

    def profile(self, player):
        return {
            m: dict(zip(("rating", "matches"), self.rating(player, m))) for m in MODES
        }

    def settle(self, match, players, mode, scores, initial=None, forfeits=()):
        with self.db:
            old = [self.rating(p, mode) for p in players]
            deltas = changes(initial or [r for r, _ in old], scores, mode)
            deltas = [
                min(0, d) if p in forfeits else d for p, d in zip(players, deltas)
            ]
            summary = {
                p: round(r + d) - round(r) for p, (r, _), d in zip(players, old, deltas)
            }
            row = self.db.execute(
                "SELECT summary FROM results WHERE match=?", (match,)
            ).fetchone()
            if row:
                return json.loads(row[0])
            self.db.execute(
                "INSERT INTO results VALUES(?,?)", (match, json.dumps(summary))
            )
            self.db.executemany(
                "INSERT OR REPLACE INTO ladder VALUES(?,?,?,?)",
                [(p, mode, r + d, n + 1) for p, (r, n), d in zip(players, old, deltas)],
            )
            return summary


class Ranked:
    def __init__(self, ladder, engine=None, clock=time.monotonic):
        self.ladder, self.clock = ladder, clock
        self.engine = engine or ROOT / "build-native/lan_engine"
        self.queue, self.matches, self.place, self.seen, self.names = {}, {}, {}, {}, {}

    def enqueue(self, p, mode, name):
        if mode not in MODES:
            raise ValueError("Choose a ranked mode.")
        if self.ladder.cooling(p):
            raise ValueError(
                "Ranked timeout after abandoning. Try again in five minutes or play casual."
            )
        if p in self.place:
            return
        if p not in self.queue:
            self.queue[p] = (mode, self.clock())
            self.names[p] = name.strip()[:20] or "Player"
        self.seen[p] = self.clock()
        self.pair()

    def pair(self):
        for mode in MODES:
            waiting = [p for p, (m, _) in self.queue.items() if m == mode]
            if len(waiting) < 4:
                continue
            rating = {p: self.ladder.rating(p, mode)[0] for p in waiting}
            for anchor in waiting:
                if anchor not in self.queue:
                    continue
                band = 150 + 6 * (self.clock() - self.queue[anchor][1])
                others = sorted(
                    (
                        p
                        for p in waiting
                        if p in self.queue
                        and p != anchor
                        and abs(rating[p] - rating[anchor]) <= band
                    ),
                    key=lambda p: abs(rating[p] - rating[anchor]),
                )
                if len(others) < 3:
                    continue
                players = [anchor, *others[:3]]
                secrets.SystemRandom().shuffle(players)
                if mode == "teams":
                    total = sum(rating[p] for p in players)
                    partner = min(
                        range(1, 4),
                        key=lambda i: abs(
                            2 * (rating[players[0]] + rating[players[i]]) - total
                        ),
                    )
                    players[partner], players[3] = players[3], players[partner]
                key = secrets.token_hex(12)
                room = Room(self.engine)
                room.leader, room.mode = -1, mode
                for i, p in enumerate(players):
                    room.slots[i] = {
                        "kind": "human",
                        "team": TEAM[i],
                        "name": unique_name(self.names[p], room.slots),
                    }
                    del self.queue[p]
                    self.place[p] = key
                self.matches[key] = dict(
                    key=key,
                    players=players,
                    room=room,
                    bans=[],
                    turn=0,
                    due=self.clock() + VETO_SECONDS,
                    finished=None,
                    forfeits=set(),
                    last=self.clock(),
                    initial=[rating[p] for p in players],
                    delta={},
                    counted=0,
                    kills=[0] * 4,
                )

    def next_turn(self, g, ban):
        if ban is not None:
            g["bans"].append(ban)
        g["turn"] += 1
        g["due"] = self.clock() + VETO_SECONDS
        if g["turn"] == 4:
            r = g["room"]
            r.theme = secrets.choice([i for i in range(6) if i not in g["bans"]])
            active, bots, teams = r.config()
            if not r.command(
                f"start {secrets.randbits(32)} {r.theme} 0 60 {active} {bots} {teams} 0"
            ):
                raise RuntimeError("Engine could not start ranked match.")
            r.phase = "game"
            r.begin_round()
            g["last"] = self.clock()

    def command(self, p, action, data):
        now = self.clock()
        self.seen[p] = now
        if action == "queue":
            self.enqueue(p, data.get("mode"), str(data.get("nickname", "Player")))
        key = self.place.get(p)
        g = self.matches.get(key)
        if action not in ("queue", "state", "cancel", "veto", "input", "leave"):
            raise ValueError("Unknown ranked action.")
        if action in ("veto", "input", "leave") and (not g or data.get("match") != key):
            raise ValueError("That match has ended.")
        if action == "cancel":
            if g and g["room"].phase != "game":
                self.dissolve(key, p)
            self.queue.pop(p, None)
        if not g or p not in self.place:
            mode = self.queue.get(p, (None,))[0]
            return {
                "phase": "queue" if mode else "idle",
                "mode": mode,
                "count": min(3, sum(m == mode for m, _ in self.queue.values())),
            }
        r, players = g["room"], g["players"]
        seat = players.index(p)
        if action == "veto":
            ban = data.get("arena")
            if (
                g["turn"] != seat
                or type(ban) is not int
                or ban not in range(6)
                or ban in g["bans"]
            ):
                raise ValueError("That veto is no longer available.")
            self.next_turn(g, ban)
        if action == "leave":
            if r.phase != "game":
                self.dissolve(key, p)
            else:
                if g["finished"] is None:
                    self.forfeit(g, p)
                else:
                    self.place.pop(p, None)
            return {"phase": "idle"}
        if action == "input":
            if (
                r.phase == "game"
                and not r.state["result"]
                and now >= r.starts_at
                and p not in g["forfeits"]
            ):
                x, y = data.get("x"), data.get("y")
                if any(type(v) is not int or v not in (-1, 0, 1) for v in (x, y)):
                    raise ValueError("Invalid movement.")
                r.command(f"move {seat} {x} {y}")
                if data.get("bomb") is True:
                    r.command(f"bomb {seat}")
            return {}
        if r.phase == "game":
            return {
                "phase": "game",
                "match": key,
                "seat": seat,
                "room": r.snapshot(),
                "delta": g["delta"].get(p),
                "kills": g["kills"][:],
                "departed": [players.index(who) for who in g["forfeits"]],
            }
        return {
            "phase": "veto",
            "match": key,
            "seat": seat,
            "turn": g["turn"],
            "bans": g["bans"][:],
            "mode": r.mode,
            "names": [s["name"] for s in r.slots],
            "seconds": max(0, int(g["due"] - now + 0.99)),
        }

    def dissolve(self, key, leaver=None):
        g = self.matches.pop(key)
        for p in g["players"]:
            if self.place.get(p) == key:
                del self.place[p]
                if (
                    leaver is not None
                    and p != leaver
                    and self.clock() - self.seen[p] < 15
                ):
                    self.queue[p] = (g["room"].mode, self.clock())
        self.stop_engine(g["room"])

    @staticmethod
    def stop_engine(room):
        if room.engine:
            room.engine.terminate()
            room.engine.wait(timeout=3)
            room.engine.stdin.close()
            room.engine.stdout.close()
            room.engine = None

    def forfeit(self, g, p):
        if p not in g["forfeits"]:
            self.ladder.abandon(g["key"], p, g["room"].mode)
            g["forfeits"].add(p)
            g["room"].command(f"out {g['players'].index(p)}")

    def tick(self):
        now = self.clock()
        for p in list(self.queue):
            if now - self.seen[p] > 15:
                del self.queue[p]
        self.pair()
        for key, g in list(self.matches.items()):
            try:
                self.tick_match(key, g, now)
            except (OSError, ValueError, RuntimeError):
                # A broken engine must not stop the clock for other arenas.
                import logging

                logging.exception("Ranked engine stopped: %s", key)
                self.dissolve(key)
        for p in list(self.seen):
            if p not in self.queue and p not in self.place and now - self.seen[p] > 60:
                self.seen.pop(p)
                self.names.pop(p, None)

    def tick_match(self, key, g, now):
        r = g["room"]
        if g["finished"] is not None:
            if now - g["finished"] > 120 or not any(
                self.place.get(p) == key for p in g["players"]
            ):
                self.dissolve(key)
            return
        if r.phase != "game":
            gone = next((p for p in g["players"] if now - self.seen[p] > 15), None)
            if gone:
                self.dissolve(key, gone)
            elif now >= g["due"]:
                self.next_turn(g, None)
            return
        for p in g["players"]:
            if now - self.seen[p] > 30:
                self.forfeit(g, p)
        if not r.state["result"] and now >= r.starts_at:
            r.command(f"tick {min(0.1, now - g['last'])}")
        if r.state["result"] and g["counted"] != r.state["round"]:
            g["counted"] = r.state["round"]
            for i, player in enumerate(r.state["players"]):
                g["kills"][i] += player["eliminations"]
        r.advance(now, now - g["last"])
        g["last"] = now
        if (r.state["result"] or {}).get("matchOver"):
            scores = list(r.state["scores"])
            if r.mode == "teams":
                scores = [
                    max(scores[j] for j in range(4) if TEAM[j] == TEAM[i])
                    for i in range(4)
                ]
            if r.mode == "ffa":
                scores = [
                    -1 if p in g["forfeits"] else s
                    for p, s in zip(g["players"], scores)
                ]
            g["delta"] = self.ladder.settle(
                key, g["players"], r.mode, scores, g["initial"], g["forfeits"]
            )
            for p in g["forfeits"]:
                g["delta"][p] -= 16
            g["finished"] = now
            self.stop_engine(r)
            for p in g["forfeits"]:
                self.place.pop(p, None)
