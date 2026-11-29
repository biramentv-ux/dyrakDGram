#!/usr/bin/env python3
"""Stage audited official iOS TDLib XCFramework into an opt-in local Flutter plugin.

Only native Apple CI runs this. Regular Flutter source-only previews remain safe.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import pathlib
import shutil
import sys


def stage(source: pathlib.Path, mobile: pathlib.Path, plugin: pathlib.Path) -> None:
    expected = (mobile.parent / "mobile/native/tdlib.lock.json").resolve()
    lock = json.loads(expected.read_text(encoding="utf8"))
    source = source.resolve(strict=True)
    provenance = json.loads((source / "TDLIB_APPLE_PROVENANCE.json").read_text(encoding="utf8"))
    if (provenance.get("source") != lock["source"] or
        provenance.get("build_profile") != "ios" or
        provenance.get("official_source_verified") is not True or
        provenance.get("native_abi_checked") is not True or
        provenance.get("production_release_approved") is not False or
        provenance.get("apple_signed") is not False):
        raise ValueError("Unreviewed or mislabelled native TDLib provenance")
    libraries = provenance.get("libraries", [])
    if len(libraries) != 2 or {x.get("platform") for x in libraries} != {"ios-device", "ios-simulator"}:
        raise ValueError("Both official device and simulator libraries are required")
    for item in libraries:
        path = source / item["platform"] / "libtdjson.dylib"
        expected_hash = hashlib.sha256(path.read_bytes()).hexdigest()
        if expected_hash != item.get("sha256"):
            raise ValueError("Official native TDLib binary hash mismatch")
    framework = source / "libtdjson.xcframework"
    if not (framework / "Info.plist").is_file() or framework.is_symlink():
        raise ValueError("Missing genuine Apple XCFramework")
    target = plugin / "ios/Frameworks/libtdjson.xcframework"
    if target.exists() or target.is_symlink():
        raise ValueError("Refusing to overwrite an existing TDLib XCFramework")
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(framework, target, symlinks=False)
    pubspec = mobile / "pubspec.yaml"
    original = pubspec.read_text(encoding="utf8")
    if original.splitlines().count("dependencies:") != 1 or "dyrak_tdlib_native" in original:
        raise ValueError("Cannot safely add local linker plugin to mobile/pubspec.yaml")
    pubspec.write_text(
        original.replace(
            "dependencies:\n",
            "dependencies:\n  dyrak_tdlib_native:\n    path: ../apple/tdlib_flutter_plugin\n",
            1,
        ),
        encoding="utf8",
    )
    print("Staged SHA-validated official TDLib XCFramework in local Flutter plugin")
    print("Native iOS linking is enabled for this build only; no binaries were committed")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=pathlib.Path, required=True)
    parser.add_argument("--mobile", type=pathlib.Path, default=pathlib.Path("mobile"))
    parser.add_argument("--plugin", type=pathlib.Path, default=pathlib.Path("apple/tdlib_flutter_plugin"))
    args = parser.parse_args()
    try:
        stage(args.source, args.mobile.resolve(), args.plugin.resolve())
        return 0
    except (ValueError, OSError, KeyError, TypeError, json.JSONDecodeError) as error:
        print("Native Apple TDLib staging REFUSED:", type(error).__name__, str(error),file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
