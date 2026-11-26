#!/usr/bin/env python3
"""Build the WebAssembly engine and assemble a clean static app in dist/app."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[1]
p = argparse.ArgumentParser()
p.add_argument("--docker", action="store_true")
args = p.parse_args()
if args.docker:
    subprocess.run(
        [
            "docker",
            "run",
            "--rm",
            "--user",
            f"{os.getuid()}:{os.getgid()}",
            "-e",
            "EM_CACHE=/src/build-wasm/cache",
            "-v",
            f"{ROOT}:/src",
            "-w",
            "/src",
            "emscripten/emsdk:4.0.15",
            "sh",
            "-c",
            "emcmake cmake -S . -B build-wasm -DCMAKE_BUILD_TYPE=Release && cmake --build build-wasm -j2",
        ],
        check=True,
    )
else:
    subprocess.run(
        [
            "emcmake",
            "cmake",
            "-S",
            str(ROOT),
            "-B",
            str(ROOT / "build-wasm"),
            "-DCMAKE_BUILD_TYPE=Release",
        ],
        check=True,
    )
    subprocess.run(["cmake", "--build", str(ROOT / "build-wasm"), "-j2"], check=True)
dest = ROOT / "dist/app"
staging = ROOT / "dist/.app-staging"
shutil.rmtree(staging, ignore_errors=True)
# Assemble a fresh copy so deleted or renamed UI files never linger in dist/app.
shutil.copytree(ROOT / "src/ui", staging)
for name in ("skirmish.mjs", "skirmish.wasm"):
    shutil.copy2(ROOT / "build-wasm" / name, staging / "engine" / name)
shutil.rmtree(dest, ignore_errors=True)
staging.rename(dest)
print("Built:", dest)
