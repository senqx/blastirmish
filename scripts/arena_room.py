"""Authoritative C++ match and room state shared by LAN and ranked hosts."""
import json, secrets, subprocess, time

ROUND_INTRO = 3.0  # Seconds of "3, 2, 1" before each round, matching offline play.
# Seconds from a round result to the next round: celebration, then a countdown.
ROUND_BREAK = 3.0


def chair_team(chair):
    return int(chair in (1, 2))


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
        self.theme = 4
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
            "countdown": round(self.countdown_left if self.paused else max(0.0, self.starts_at - time.monotonic()), 2),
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
                self.slots[i]["team"] = chair_team(self.chairs[i])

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
