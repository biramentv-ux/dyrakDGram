#!/usr/bin/env python3
"""TDLib native ABI smoke test. Does not log in, download, or print credentials.

Examples:
  python scripts/tdlib_native_smoke.py --library "C:\trusted\tdjson.dll"
  python scripts/tdlib_native_smoke.py --library /usr/local/lib/libtdjson.so

Only run this against your own independently verified official TDLib build.
"""
from __future__ import annotations

import argparse
import ctypes
import hashlib
import json
import os
from pathlib import Path
import sys
import time


def authorization_kind(event: dict) -> str | None:
    kind = event.get("@type")
    if kind == "updateAuthorizationState":
        return event.get("authorization_state", {}).get("@type")
    if kind and kind.startswith("authorizationState"):
        return kind
    return None


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while block := handle.read(1024 * 1024):
            digest.update(block)
    return digest.hexdigest()


def run_smoke(path: Path, timeout_seconds: float) -> str:
    library = ctypes.CDLL(str(path))
    create = library.td_json_client_create
    create.restype = ctypes.c_void_p
    create.argtypes = []

    send = library.td_json_client_send
    send.restype = None
    send.argtypes = [ctypes.c_void_p, ctypes.c_char_p]

    receive = library.td_json_client_receive
    receive.restype = ctypes.c_char_p
    receive.argtypes = [ctypes.c_void_p, ctypes.c_double]

    destroy = library.td_json_client_destroy
    destroy.restype = None
    destroy.argtypes = [ctypes.c_void_p]

    client = create()
    if not client:
        raise RuntimeError("TDLib returned a null JSON client pointer")
    try:
        request = {"@type": "getAuthorizationState", "@extra": "dyrakdgram-native-smoke"}
        send(client, json.dumps(request).encode("utf-8"))
        deadline = time.monotonic() + timeout_seconds
        while time.monotonic() < deadline:
            raw = receive(client, min(0.5, max(0.01, deadline - time.monotonic())))
            if not raw:
                continue
            event = json.loads(raw.decode("utf-8"))
            kind = authorization_kind(event)
            if kind:
                return kind
            if event.get("@type") == "error" and event.get("@extra") == request["@extra"]:
                # A matching error is only shown by class, never with possible credentials.
                raise RuntimeError("TDLib returned an error for getAuthorizationState")
        raise TimeoutError("Native TDLib did not respond to getAuthorizationState in time")
    finally:
        destroy(client)


def main() -> int:
    parser = argparse.ArgumentParser(description="Verify official TDLib native JSON ABI without Telegram login")
    parser.add_argument("--library", default=os.getenv("DYRAKDGRAM_TDLIB_LIBRARY"),
                        help="Absolute path to a verified official TDLib native library")
    parser.add_argument("--timeout", type=float, default=15, help="Response timeout in seconds")
    args = parser.parse_args()

    if not args.library:
        print("Specify --library or DYRAKDGRAM_TDLIB_LIBRARY", file=sys.stderr)
        return 2
    if args.timeout <= 0 or args.timeout > 120:
        print("Timeout must be between 0 and 120 seconds", file=sys.stderr)
        return 2
    candidate = Path(args.library).expanduser()
    if not candidate.is_absolute() or not candidate.is_file():
        print("Provide an existing absolute path to the native TDLib binary", file=sys.stderr)
        return 2

    print("TDLib native binary:", candidate.name)
    print("TDLib SHA256:", sha256_file(candidate))
    try:
        kind = run_smoke(candidate, args.timeout)
    except (OSError, AttributeError, RuntimeError, TimeoutError, ValueError, json.JSONDecodeError) as error:
        print("Native TDLib smoke test FAILED:", type(error).__name__, str(error), file=sys.stderr)
        return 1
    print("TDLib native API OK; authorization state:", kind)
    print("No login, credentials, account messages or server session were tested.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
