#!/usr/bin/env python3
"""Create a fresh available iPhone Simulator on macOS GitHub Actions.

Do not assume a fixed Xcode, iPhone model or iOS runtime is installed.
No physical devices or Telegram account credentials are used.
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from collections.abc import Callable
from typing import Any


def version_tuple(value: str) -> tuple[int, ...]:
    digits = re.findall(r"\d+", value or "")
    return tuple(map(int, digits[:3])) or (0,)


def simulator_candidates(
    runtimes: list[dict[str, Any]], device_types: list[dict[str, Any]]
) -> list[tuple[str, str, str]]:
    ios = [
        runtime for runtime in runtimes
        if runtime.get("isAvailable", True) is True
        and isinstance(runtime.get("identifier"), str)
        and re.search(r"(?:^|\.)iOS[-.]", runtime["identifier"])
    ]
    ios.sort(
        key=lambda runtime: version_tuple(runtime.get("version") or runtime["identifier"]),
        reverse=True,
    )
    iphones = [
        device for device in device_types
        if device.get("name", "").startswith("iPhone ")
        and isinstance(device.get("identifier"), str)
    ]
    iphones.sort(
        key=lambda device: (
            int(bool(re.search(r"\biPhone (?:1[6-9]|[2-9]\d)", device["name"]))),
            version_tuple(device["name"]),
            int("Pro" in device["name"]),
        ),
        reverse=True,
    )
    return [
        (runtime["identifier"], device["identifier"], device["name"])
        for runtime in ios for device in iphones
    ]


def create_simulator(
    runner: Callable[..., str] | None = None,
) -> tuple[str, str, str]:
    if runner is None:
        def runner(*args: str) -> str:
            return subprocess.check_output(["xcrun", "simctl", *args], text=True)
    runtimes = json.loads(runner("list", "-j", "runtimes")).get("runtimes", [])
    devices = json.loads(runner("list", "-j", "devicetypes")).get("devicetypes", [])
    candidates = simulator_candidates(runtimes, devices)
    if not candidates:
        raise RuntimeError("No available installed iOS runtime and iPhone device type")
    errors = []
    for runtime, devtype, model in candidates[:30]:
        try:
            udid = runner("create", "dyrakDGram CI iPhone", devtype, runtime).strip()
            if not re.fullmatch(r"[0-9A-Fa-f-]{36}", udid):
                raise RuntimeError("simctl create returned an invalid simulator UUID")
            return udid, runtime, model
        except (subprocess.CalledProcessError, RuntimeError) as exc:
            errors.append(f"{runtime} {model}: {type(exc).__name__}")
    raise RuntimeError("Cannot create an iPhone Simulator: " + "; ".join(errors[:6]))


def main() -> int:
    if sys.platform != "darwin":
        print("iOS Simulator requires Xcode on macOS.", file=sys.stderr)
        return 1
    try:
        udid, runtime, model = create_simulator()
    except (subprocess.CalledProcessError, OSError, RuntimeError, ValueError) as exc:
        print(f"iOS Simulator provisioning failed: {exc}", file=sys.stderr)
        return 1
    print(f"Created simulator: {model} / {runtime} / {udid}", file=sys.stderr)
    print(udid)  # Only UUID goes to stdout, for SIMULATOR_UDID capture.
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
