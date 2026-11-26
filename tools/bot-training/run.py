#!/usr/bin/env python3
"""Unattended local training supervisor. No network, credentials, or publication."""
import argparse
import datetime as dt
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser()
parser.add_argument("--deadline", required=True, help="UTC ISO-8601 finish deadline")
parser.add_argument("--workers", type=int, default=8)
parser.add_argument("--output", default="build-training/volcano-10h")
parser.add_argument("--detach", action="store_true")
args = parser.parse_args()
output = ROOT / args.output
output.mkdir(parents=True, exist_ok=True)
if args.detach:
    command = [
        sys.executable,
        str(Path(__file__).resolve()),
        "--deadline",
        args.deadline,
        "--workers",
        str(args.workers),
        "--output",
        str(output),
    ]
    with (output / "supervisor.log").open("a") as log:
        child = subprocess.Popen(
            command,
            cwd=ROOT,
            stdin=subprocess.DEVNULL,
            stdout=log,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
    print(
        json.dumps(
            {
                "supervisor_pid": child.pid,
                "output": str(output),
                "deadline": args.deadline,
            }
        )
    )
    sys.exit(0)

status_path = output / "status.json"
state = {
    "started_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
    "deadline_utc": args.deadline,
    "supervisor_pid": os.getpid(),
    "workers": args.workers,
}


def status(stage, **values):
    state.update(
        stage=stage, updated_utc=dt.datetime.now(dt.timezone.utc).isoformat(), **values
    )
    temporary = status_path.with_suffix(".tmp")
    temporary.write_text(json.dumps(state, indent=2) + "\n")
    temporary.replace(status_path)


def checked(command, log_name):
    with (output / log_name).open("w") as log:
        subprocess.run(
            command, cwd=ROOT, stdout=log, stderr=subprocess.STDOUT, check=True
        )


try:
    deadline = dt.datetime.fromisoformat(
        args.deadline.replace("Z", "+00:00")
    ).timestamp()
    # Reserve five minutes for held-out evaluation, model verification, and native
    # checks. Each completed generation can overrun the evolutionary budget slightly.
    seconds = max(0, deadline - time.time() - 300)
    status("training", evolutionary_budget_seconds=seconds)
    command = [
        str(ROOT / "build-training/bot_trainer"),
        "--seconds",
        str(seconds),
        "--workers",
        str(args.workers),
        "--population",
        "48",
        "--games",
        "12",
        "--validation-games",
        "384",
        "--output",
        str(output),
    ]
    with (output / "training.log").open("w") as log:
        process = subprocess.Popen(
            command,
            cwd=ROOT,
            stdin=subprocess.DEVNULL,
            stdout=log,
            stderr=subprocess.STDOUT,
        )
        status("training", trainer_pid=process.pid)
        while process.poll() is None:
            time.sleep(30)
            status("training", checkpoint_exists=(output / "champion.policy").exists())
        if process.returncode:
            raise RuntimeError(f"Trainer exited with code {process.returncode}")
    report = json.loads((output / "report.json").read_text())
    status("validating", report=report)
    exported = ROOT / "models/volcano-v1"
    exported.mkdir(parents=True, exist_ok=True)
    for name in ("easy.policy", "normal.policy", "hard.policy", "report.json"):
        shutil.copy2(output / name, exported / name)
    if report["accepted"]:
        target = ROOT / "src/bots/trained.hpp"
        previous = target.read_bytes()
        shutil.copy2(output / "trained.hpp", target)
        try:
            checked(["cmake", "--build", "build-native", "-j2"], "native-build.log")
            checked(
                ["ctest", "--test-dir", "build-native", "--output-on-failure"],
                "native-tests.log",
            )
            checked(
                ["cmake", "--build", "build-sanitize", "-j2"], "sanitizer-build.log"
            )
            checked(
                ["ctest", "--test-dir", "build-sanitize", "--output-on-failure"],
                "sanitizer-tests.log",
            )
        except Exception:
            target.write_bytes(previous)
            raise
        weights = []
        for name in ("easy.policy", "normal.policy", "hard.policy"):
            lines = (exported / name).read_text().splitlines()
            if lines[0] != "BLASTIRMISH_POLICY 1 482":
                raise RuntimeError("Unexpected exported policy format")
            weights.append([float(w) for w in lines[1:]])
        import math

        if any(
            len(w) != 482 or any(not math.isfinite(x) or abs(x) > 100 for x in w)
            for w in weights
        ):
            raise RuntimeError("Invalid exported weights")
        model_json = (
            json.dumps({"version": 1, "accepted": True, "weights": weights}) + "\n"
        )
        for model_path in (
            ROOT / "src/ui/models/trained.json",
            ROOT / "dist/app/models/trained.json",
        ):
            model_path.parent.mkdir(parents=True, exist_ok=True)
            temporary = model_path.with_suffix(".tmp")
            temporary.write_text(model_json)
            temporary.replace(model_path)
        status(
            "complete",
            model_promoted=True,
            web_rebuild_required=False,
            completed_utc=dt.datetime.now(dt.timezone.utc).isoformat(),
        )
    else:
        status(
            "complete",
            model_promoted=False,
            web_rebuild_required=False,
            reason="Held-out performance did not pass the baseline gate; rule bots retained.",
            completed_utc=dt.datetime.now(dt.timezone.utc).isoformat(),
        )
except Exception as error:
    sanitizer_log = output / "sanitizer-tests.log"
    sandbox_issue = (
        sanitizer_log.exists()
        and "LeakSanitizer does not work under ptrace" in sanitizer_log.read_text()
    )
    status(
        "awaiting_verification" if sandbox_issue else "failed",
        error=str(error),
        checkpoint_exists=(output / "champion.policy").exists(),
    )
    raise
