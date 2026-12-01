"""Four verified test identities; real production coordinator, SQLite and C++ engine."""

import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ranked.service import Ladder, Ranked, changes
from ranked.api import Api


class RankedTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.clock = 10000.0
        self.patch = patch("time.monotonic", lambda: self.clock)
        self.patch.start()
        self.addCleanup(self.patch.stop)
        self.db = Ladder(str(Path(self.tmp.name) / "ladder"))
        self.addCleanup(self.db.db.close)
        self.service = Ranked(self.db, clock=lambda: self.clock)
        self.api = Api(
            self.service,
            {},
            verify=lambda code, config: {
                "code" + str(i): "play" + str(i) for i in range(8)
            }[code],
        )
        self.tokens = [self.login(i) for i in range(8)]
        self.addCleanup(
            lambda: [
                self.service.stop_engine(g["room"])
                for g in self.service.matches.values()
            ]
        )

    def login(self, i):
        return self.api.request(
            "session", {"code": "code" + str(i), "version": self.api.version}, ""
        )["token"]

    def req(self, i, path, **kw):
        return self.api.request(path, kw, self.tokens[i])

    def match(self, mode):
        for i in range(4):
            s = self.req(i, "queue", nickname="Same", mode=mode)
        self.assertEqual(s["phase"], "veto")
        for turn in range(4):
            i = next(i for i in range(4) if self.req(i, "state")["seat"] == turn)
            with self.assertRaises(ValueError):
                self.req((i + 1) % 4, "veto", match=s["match"], arena=turn)
            if turn == 3:
                self.clock += 10
                self.service.tick()  # timeout is a pass, not a random ban
            else:
                self.req(i, "veto", match=s["match"], arena=turn)
        return self.req(0, "state")

    def test_guest_and_unverified_identity(self):
        with self.assertRaises(PermissionError):
            self.api.request("queue", {"mode": "ffa"}, "")
        with self.assertRaises(PermissionError):
            self.api.request(
                "session",
                {"version": self.api.version, "code": "forged", "player_id": "play0"},
                "",
            )
        with self.assertRaises(ValueError):
            self.api.request("session", {"version": "wrong", "code": "code0"}, "")

    def test_draft_cancel_queue_separation(self):
        for i in range(4):
            self.req(i, "queue", mode="ffa" if i % 2 else "teams")
        self.assertFalse(self.service.matches)
        self.req(4, "queue", mode="teams")
        s = self.req(5, "queue", mode="teams")
        self.assertEqual(s["mode"], "teams")
        self.req(0, "cancel")
        self.assertFalse(self.service.matches)
        self.assertEqual(self.req(2, "state")["phase"], "queue")
        self.clock += 16
        self.service.tick()
        self.assertFalse(self.service.queue)

    def test_match_to_result_and_abandon(self):
        s = self.match("ffa")
        self.assertEqual(s["phase"], "game")
        key = s["match"]
        room = s["room"]
        self.assertNotIn(room["theme"], [0, 1, 2])
        self.assertEqual(room["state"]["layout"], "big")
        self.assertEqual(len({r["name"] for r in room["slots"]}), 4)
        with self.assertRaises(ValueError):
            self.req(0, "finish", scores=[100] * 4)
        self.tokens[0] = self.login(0)
        self.assertEqual(self.req(0, "state")["match"], key)
        for i in (1, 2):
            self.req(i, "leave", match=key)
        self.assertEqual(self.req(1, "profile")["ffa"]["rating"], 1000)
        self.assertEqual(self.req(1, "queue", mode="teams")["phase"], "queue")
        for step in range(1100):
            self.clock += 0.1
            self.req(0, "state")
            self.service.tick()
            if step == 100:
                self.assertNotIn(
                    self.req(3, "state")["seat"], self.req(0, "state")["departed"]
                )
            if self.service.matches[key]["finished"] is not None:
                break
        s = self.req(0, "state")
        self.assertTrue(s["room"]["state"]["result"]["matchOver"])
        self.assertGreater(s["delta"], 0)
        self.assertEqual(len(s["departed"]), 2)
        self.assertEqual(self.req(1, "profile")["ffa"]["rating"], 984)
        self.assertEqual(self.req(0, "profile")["ffa"]["matches"], 1)
        self.assertEqual(self.req(0, "profile")["teams"]["matches"], 0)
        self.req(0, "leave", match=key)
        self.assertEqual(self.req(0, "state")["phase"], "idle")

    def test_leader_reconnects_after_missing_rounds(self):
        for mode in ("ffa", "teams"):
            with self.subTest(mode=mode):
                s = self.match(mode)
                key = s["match"]
                seat = s["seat"]
                g = self.service.matches[key]
                r = g["room"]

                def advance(seconds, online):
                    for _ in range(round(seconds * 10)):
                        self.clock += 0.1
                        for i in online:
                            self.req(i, "state")
                        self.service.tick()

                # Win the opening round; the disconnect must not erase this point.
                for i in range(4):
                    if i != seat:
                        r.command(f"skip {i}")
                advance(12, range(4))
                self.assertEqual(r.state["round"], 2)
                self.assertEqual(r.state["scores"][seat], 1)
                advance(35, (1, 2, 3))
                self.assertTrue(r.state["players"][seat]["active"])
                self.assertFalse(r.state["players"][seat]["alive"])
                for i in range(4):
                    if i != seat:
                        r.command(f"skip {i}")
                advance(12, (1, 2, 3))
                self.assertEqual(r.state["round"], 3)
                self.assertFalse(r.state["players"][seat]["alive"])
                session = self.api.request(
                    "session", {"code": "code0", "version": self.api.version}, ""
                )
                self.assertTrue(session["rejoin"])
                self.tokens[0] = session["token"]
                restored = self.req(0, "state")
                self.assertEqual((restored["match"], restored["seat"]), (key, seat))
                self.assertTrue(restored["waitingNextRound"])
                self.assertEqual(restored["departed"], [])
                self.assertEqual(r.state["scores"][seat], 1)
                self.req(0, "input", match=key, x=0, y=0, bomb=True)
                self.assertFalse(r.state["bombs"])
                for i in range(4):
                    if i != seat:
                        r.command(f"skip {i}")
                advance(12, range(4))
                self.assertTrue(r.state["players"][seat]["alive"])
                self.assertFalse(self.req(0, "state")["waitingNextRound"])
                self.req(0, "input", match=key, x=0, y=0, bomb=True)
                self.assertEqual(r.state["bombs"][0]["owner"], seat)
                self.assertEqual(self.req(0, "profile")[mode]["rating"], 1000)
                self.service.dissolve(key)

    def test_only_confirmed_team_leaver_gets_extra_penalty(self):
        s = self.match("teams")
        key = s["match"]
        g = self.service.matches[key]
        leaver = self.db.account("play0")
        seat = s["seat"]
        partner = 3 - seat
        self.req(0, "leave", match=key)
        self.assertEqual(g["forfeits"], {leaver})
        self.assertEqual(self.req(0, "queue", mode="ffa")["phase"], "queue")
        for idx in range(4):
            if idx != seat and idx != partner:
                g["room"].command(f"out {idx}")
        for _ in range(550):
            self.clock += 0.1
            for i in (1, 2, 3):
                self.req(i, "state")
            self.service.tick()
            if g["finished"] is not None:
                break
        self.assertEqual(g["delta"][leaver], -16)
        self.assertEqual(g["delta"][g["players"][partner]], 16)
        self.assertEqual(self.req(0, "profile")["teams"]["matches"], 1)

    def test_team_balance_and_result_ledger(self):
        s = self.match("teams")
        self.assertTrue(s["room"]["state"]["teamMode"])
        players = self.service.matches[s["match"]]["players"]
        scores = [3, 1, 1, 3]
        d = self.db.settle(s["match"], players, "teams", scores)
        self.assertEqual(d, self.db.settle(s["match"], players, "teams", scores))
        self.assertEqual([d[p] for p in players], [16, -16, -16, 16])
        self.assertEqual(changes([1000] * 4, [0] * 4, "ffa"), [0] * 4)


if __name__ == "__main__":
    unittest.main()
