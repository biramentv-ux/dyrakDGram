#!/usr/bin/env python3
"""Build and validate checksummed omniplatform DEV-PREVIEW artifacts.

Never certify TDLib, runtime security, physical hardware, or signing from an archive.
Requires exactly six distinct platform packages; rejects unexpected executables.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import re
import sys

VERSION = re.compile(r"^v[0-9]+\.[0-9]+\.[0-9]+-alpha\.[0-9]+$")
SHA40 = re.compile(r"^[0-9a-f]{40}$")


def assets_for_version(version: str):
    root = f"dyrakDGram-{version}"
    return {
        "desktop-windows": (re.compile(rf"^{re.escape(root)}-windows-(X64|ARM64)-requires-TDLib\.zip$"), "native-TDLib-not-bundled"),
        "desktop-linux": (re.compile(rf"^{re.escape(root)}-linux-(X64|ARM64)-requires-TDLib\.tar\.gz$"), "native-TDLib-not-bundled"),
        "desktop-macos": (re.compile(rf"^{re.escape(root)}-macos-(X64|ARM64)-requires-TDLib\.tar\.gz$"), "native-TDLib-not-bundled"),
        "browser": (re.compile(rf"^{re.escape(root)}-web-TDWeb\.zip$"), "self-hosted-TDWeb-HTTPS-required"),
        "android": (re.compile(rf"^{re.escape(root)}-android-debug-NO-TDLIB\.apk$"), "DEBUG-NO-NATIVE-TDLIB-NOT-READY"),
        "ios": (re.compile(rf"^{re.escape(root)}-ios-unsigned-NO-TDLIB\.zip$"), "UNSIGNED-APP-NOT-IPA-NO-NATIVE-TDLIB"),
    }


def manifest(directory: Path, version: str, commit: str) -> dict:
    if not VERSION.fullmatch(version):
        raise ValueError("Version must be a versioned alpha preview tag")
    if not SHA40.fullmatch(commit):
        raise ValueError("Only a pinned 40-character Git source SHA is permitted")
    if not directory.is_dir():
        raise ValueError("Release asset directory is missing")

    expectations = assets_for_version(version)
    seen = set()
    records = []
    for label, (pattern, limitation) in expectations.items():
        files = [p for p in directory.iterdir() if pattern.fullmatch(p.name)]
        if len(files) != 1:
            raise ValueError(f"Expected exactly one {label} package; found {len(files)}")
        file = files[0]
        if file.is_symlink() or not file.is_file() or file.stat().st_size == 0:
            raise ValueError(f"Unsafe, symlinked or empty artifact: {file.name}")
        digest = hashlib.sha256()
        with file.open("rb") as source:
            for chunk in iter(lambda: source.read(1024 * 1024), b""):
                digest.update(chunk)
        seen.add(file.name)
        records.append({
            "target": label,
            "filename": file.name,
            "sha256": digest.hexdigest(),
            "bytes": file.stat().st_size,
            "limitation": limitation,
        })

    permitted = {"RELEASE_NOTES.md", "RELEASE_MANIFEST.json", "SHA256SUMS"} | seen
    unexpected = {p.name for p in directory.iterdir()} - permitted
    if unexpected:
        raise ValueError(f"Unreviewed release files: {sorted(unexpected)}")

    return {
        "schema_version": 1,
        "version": version,
        "commit_sha": commit,
        "release_kind": "developer_prerelease",
        "production_release_approved": False,
        "app_store_signed": False,
        "native_tdlib_bundled": False,
        "physical_device_telegram_login_verified": False,
        "independent_security_audit": False,
        "targets": sorted(records, key=lambda x: x["target"]),
        "documentation": "RELEASE_NOTES.md",
    }


def publish_metadata(directory: Path, version: str, commit: str) -> dict:
    data = manifest(directory, version, commit)
    (directory / "RELEASE_MANIFEST.json").write_text(
        json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )
    checksums = "".join(
        f"{item['sha256']}  {item['filename']}\n"
        for item in sorted(data["targets"], key=lambda x: x["filename"])
    )
    (directory / "SHA256SUMS").write_text(checksums, encoding="utf-8")
    return data


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--directory", required=True, type=Path)
    parser.add_argument("--version", required=True)
    parser.add_argument("--commit", required=True)
    opts = parser.parse_args()
    try:
        result = publish_metadata(opts.directory, opts.version, opts.commit)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 0
    except (OSError, ValueError) as exc:
        print(f"RELEASE PACKAGE BLOCKED: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
