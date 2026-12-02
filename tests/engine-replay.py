"""Compare authoritative snapshots from two native LAN engines, without wall clocks."""
import subprocess
import sys


def replay(binary, commands):
    return subprocess.run(
        [binary], input="\n".join(commands) + "\n", text=True, capture_output=True,
        check=True, timeout=30,
    ).stdout.splitlines()


def compare(before, after):
    ticks = 0
    for theme in range(6):
        for layout in range(2):
            for bots in (0, 14):
                # A stationary four-human game exercises the whole hazard schedule.
                # The bot game also exercises movement, chains and elimination credit.
                commands = [f"start {9000+theme} {theme} {layout} 60 15 {bots} -1"]
                for i in range(1401):
                    if bots and i % 41 == 0:
                        dx, dy = ((1, 0), (0, 1), (-1, 0), (0, -1))[(i // 41) % 4]
                        commands.extend([f"move 0 {dx} {dy}", "bomb 0"])
                    commands.append("tick 0.1")
                old, new = replay(before, commands), replay(after, commands)
                assert len(old) == len(new) == len(commands)
                for i, (a, b) in enumerate(zip(old, new)):
                    if a != b:
                        raise AssertionError(f"theme={theme} layout={layout} bots={bots} command {i} ({commands[i]})")
                    ticks += commands[i].startswith("tick")
                    if '"result":{"winner"' in a:
                        break
    print(f"PASS identical authoritative snapshots across 24 rounds, {ticks} active ticks")


if __name__ == "__main__":
    compare(*sys.argv[1:])
