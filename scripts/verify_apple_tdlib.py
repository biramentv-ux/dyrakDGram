#!/usr/bin/env python3
"""Fail-closed Mach-O TDLib ABI gate and machine-readable preview provenance."""
from __future__ import annotations
import argparse
import datetime
import hashlib
import json
import pathlib
import re
import subprocess
import sys

EXPORTS = ("td_create_client_id", "td_send", "td_receive",
           "td_json_client_create", "td_json_client_send",
           "td_json_client_receive", "td_json_client_destroy")
PLATFORMS = ("macos", "ios-device", "ios-simulator")


def check_symbols(output: str) -> None:
    symbols = set(re.findall(r"(?m)^[0-9a-fA-F]+\s+[A-Za-z]\s+(_[A-Za-z0-9_]+)$", output))
    for name in EXPORTS:
        if "_" + name not in symbols:
            raise ValueError("Missing official TDLib symbol: " + name)


def check_dependencies(output: str) -> None:
    # On a universal/fat Mach-O, otool -L repeats the library heading for
    # EVERY architecture, not just the first line. Those absolute file paths
    # describe the file being inspected, not a dylib it depends upon.
    # Do not skip actual absolute dependency lines with compatibility versions.
    headers = re.compile(r"^(?:.+\.dylib|.*libtdjson\.framework/libtdjson)(?: \(architecture [A-Za-z0-9_-]+\))?:$")
    saw_header = False
    for line in output.splitlines():
        stripped = line.strip()
        if headers.fullmatch(stripped):
            saw_header = True
            continue
        if not stripped:
            continue
        if not saw_header:
            raise ValueError("Invalid otool -L output: missing Mach-O library header")
        dependency = stripped.split(" (", 1)[0]
        if dependency.startswith(("/usr/local/", "/opt/homebrew/", "/private/",
                                  "/Users/", "/tmp/", "/var/", "/opt/", "/Library/")):
            raise ValueError("Unbundled third-party dylib path: " + dependency)
        if not dependency.startswith(("/usr/lib/", "/System/Library/", "@rpath/")):
            raise ValueError("Unexpected install-name dependency: " + dependency)


def verify_library(binary: pathlib.Path, platform: str) -> dict:
    if platform not in PLATFORMS:
        raise ValueError("Unsupported Apple binary platform")
    if not binary.is_file() or binary.stat().st_size == 0:
        raise ValueError("Missing Apple native TDLib binary")
    def capture(*args: str) -> str:
        return subprocess.check_output(args, text=True)
    kind = capture("file", "-b", str(binary))
    if "Mach-O" not in kind:
        raise ValueError("Binary is not a Mach-O library")
    architectures = capture("lipo", "-archs", str(binary)).split()
    if platform == "ios-device" and "arm64" not in architectures:
        raise ValueError("iOS device arm64 slice is missing")
    if platform == "ios-simulator" and "arm64" not in architectures and "x86_64" not in architectures:
        raise ValueError("iOS Simulator arm64/x86_64 slice is missing")
    if platform == "macos" and not set(architectures) & {"arm64", "x86_64"}:
        raise ValueError("macOS Apple architecture missing")
    check_symbols(capture("nm", "-gU", str(binary)))
    check_dependencies(capture("otool", "-L", str(binary)))
    return {"name": binary.name, "platform": platform,
            "architectures": architectures, "sha256": hashlib.sha256(binary.read_bytes()).hexdigest()}


def provenance(lock_file: pathlib.Path, root: pathlib.Path, platform: str) -> dict:
    lock = json.loads(lock_file.read_text(encoding="utf8"))
    source = lock["source"]
    if (source["repository"] != "https://github.com/tdlib/td.git"
        or source["license"] != "BSL-1.0"
        or not re.fullmatch(r"[a-f0-9]{40}", source["revision"])
        or not re.fullmatch(r"[a-f0-9]{40}", source["git_tree"])):
        raise ValueError("Unpinned or unexpected TDLib source")
    paths = {"macos": [("libtdjson.dylib", "macos")],
             "ios": [("ios-device/libtdjson.framework/libtdjson", "ios-device"),
                     ("ios-simulator/libtdjson.framework/libtdjson", "ios-simulator")]}
    if platform not in paths:
        raise ValueError("Unknown Apple build profile")
    libs = [verify_library(root / file, target) for file, target in paths[platform]]
    if platform == "ios" and not (root / "libtdjson.xcframework/Info.plist").is_file():
        raise ValueError("iOS XCFramework missing")
    return {
        "schema_version": 1,
        "source": source,
        "libraries": libs,
        "external_dependencies": lock["external_dependencies"],
        "build_profile": platform,
        "built_at_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "official_source_verified": True,
        "native_abi_checked": True,
        "production_release_approved": False,
        "apple_signed": False,
        "physical_device_telegram_login_verified": False,
        "third_party_dependency_audit_approved": False
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--library", type=pathlib.Path)
    parser.add_argument("--platform", required=True)
    parser.add_argument("--manifest", type=pathlib.Path)
    parser.add_argument("--source-lock", type=pathlib.Path)
    parser.add_argument("--output-dir", type=pathlib.Path)
    args = parser.parse_args()
    try:
        if args.library is not None:
            result = verify_library(args.library, args.platform)
            print("Verified official Apple TDLib binary:", result)
        else:
            if not all((args.manifest, args.source_lock, args.output_dir)):
                raise ValueError("Manifest mode requires --source-lock and --output-dir")
            result = provenance(args.source_lock, args.output_dir, args.platform)
            args.manifest.write_text(json.dumps(result, indent=2, ensure_ascii=False)+"\n",encoding="utf8")
            print("Generated unsigned Apple native source-and-ABI provenance")
        return 0
    except (ValueError, OSError, subprocess.CalledProcessError, KeyError, json.JSONDecodeError) as error:
        print("Official Apple TDLib audit failed:", type(error).__name__, str(error),file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
