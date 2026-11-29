#!/usr/bin/env python3
"""Stage only an explicitly approved, audited Android TDLib JNI bundle.

This tool cannot by itself prove the binary was compiled from the pinned
source. It requires an independently supplied per-binary SHA-256 allowlist,
and never creates production signing or physical QA evidence.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sys
import tempfile

from mobile_tdlib_audit import audit_android, validate_lock

ROOT = Path(__file__).resolve().parents[1]
SHA256 = re.compile(r"^[a-f0-9]{64}$")
SHA40 = re.compile(r"^[a-f0-9]{40}$")
REQUIRED_ABIS = ("arm64-v8a", "armeabi-v7a", "x86_64")


def file_sha256(path: Path) -> str:
    state = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            state.update(chunk)
    return state.hexdigest()


def verify_allowlist(source: Path, allowlist: dict, lock: dict) -> list[dict]:
    if set(allowlist) != {"schema_version", "source_revision",
                           "source_git_tree", "native_sha256"}:
        raise ValueError("Native allowlist schema mismatch")
    if allowlist["schema_version"] != 1 or (
            allowlist["source_revision"] != lock["source"]["revision"]) or (
            allowlist["source_git_tree"] != lock["source"]["git_tree"]):
        raise ValueError("Native source revision/tree does not match pinned TDLib")
    hashes = allowlist["native_sha256"]
    if not isinstance(hashes, dict):
        raise ValueError("Native SHA256 map required")
    expected = set()
    actual = []
    for abi in REQUIRED_ABIS:
        directory = source / abi
        if not directory.is_dir() or directory.is_symlink():
            raise ValueError(f"Missing, symlinked or invalid native ABI: {abi}")
        entries = list(directory.iterdir())
        if not entries:
            raise ValueError(f"Empty ABI directory: {abi}")
        for file in entries:
            if file.is_symlink() or not file.is_file() or file.suffix != ".so":
                raise ValueError(f"Unreviewed native file or symlink: {file}")
            rel = f"{abi}/{file.name}"
            if rel in expected:
                raise ValueError(f"Duplicate native filename: {rel}")
            expected.add(rel)
            claimed = hashes.get(rel)
            if not isinstance(claimed, str) or not SHA256.fullmatch(claimed):
                raise ValueError(f"Missing pinned SHA-256 for {rel}")
            digest = file_sha256(file)
            if digest != claimed:
                raise ValueError(f"Native binary digest mismatch: {rel}")
            actual.append({
                "path": rel, "sha256": digest,
                "bytes": file.stat().st_size,
            })
    if set(hashes) != expected:
        raise ValueError(f"Native SHA-256 allowlist has extra/missing files: "
                         f"{sorted(set(hashes) ^ expected)}")
    if len(actual) < 3:
        raise ValueError("Not all native ABI folders contain TDLib files")
    return actual


def stage(source: Path, mobile: Path, allowlist_path: Path, lock_path: Path,
          *, require_production_approval: bool = False) -> dict:
    source = source.absolute()
    mobile = mobile.absolute()
    lock = json.loads(lock_path.read_text(encoding="utf-8"))
    validate_lock(lock)
    if source.is_symlink() or not source.is_dir():
        raise ValueError("Native source must be a real directory")
    manifest = json.loads(allowlist_path.read_text(encoding="utf-8"))
    entries = verify_allowlist(source, manifest, lock)
    if require_production_approval:
        deps = lock.get("external_dependencies", [])
        if lock.get("audit_approved") is not True or any(
                entry.get("version") == "UNRESOLVED" or
                not isinstance(entry.get("sha256"), str) or
                not SHA256.fullmatch(entry["sha256"]) for entry in deps):
            raise ValueError("PRODUCTION BLOCKED: native dependencies/SBOM are not approved")

    # Validate actual ELF machine types, SONAME exports, and NEEDED closure
    # before transferring executable libraries into the Android build.
    audited = audit_android(source, lock)
    if {x["path"] for x in audited} != {x["path"] for x in entries}:
        raise ValueError("Native audit files do not match the allowlist")
    if not (mobile / "android/app/src/main/AndroidManifest.xml").is_file():
        raise ValueError("Generate and harden Flutter Android scaffold first")
    dest = mobile / "android/app/src/main/jniLibs"
    if dest.exists():
        raise ValueError("Refusing to replace existing jniLibs; clean the tree first")
    with tempfile.TemporaryDirectory(prefix="tdlib-jni-", dir=dest.parent) as temporary:
        pending = Path(temporary) / "jniLibs"
        pending.mkdir()
        for abi in REQUIRED_ABIS:
            (pending / abi).mkdir()
        for entry in entries:
            relative = Path(entry["path"])
            shutil.copyfile(source / relative, pending / relative)
            if file_sha256(pending / relative) != entry["sha256"]:
                raise ValueError(f"Staged binary digest changed: {relative}")
        pending.rename(dest)

    record = {
        "schema_version": 1,
        "status": "source-and-binary-audit-only-not-device-verified",
        "production_release_approved": False,
        "physical_device_telegram_login_verified": False,
        "official_source_revision_claim": lock["source"]["revision"],
        "source_git_tree_claim": lock["source"]["git_tree"],
        "native_libraries": sorted(entries, key=lambda x: x["path"]),
        "limitations": "A SHA256 allowlist identifies the supplied files; "
                       "it does not independently prove compiler provenance, "
                       "license review, runtime safety or real device operation.",
    }
    (dest / "TDLIB_STAGING_AUDIT.json").write_text(
        json.dumps(record, indent=2) + "\n", encoding="utf-8")
    return record


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source-jni", type=Path, required=True)
    parser.add_argument("--mobile", type=Path, default=ROOT / "mobile")
    parser.add_argument("--allowlist", type=Path, required=True)
    parser.add_argument("--lock", type=Path, default=ROOT / "mobile/native/tdlib.lock.json")
    parser.add_argument("--require-production-approval", action="store_true")
    args = parser.parse_args()
    try:
        result = stage(args.source_jni, args.mobile, args.allowlist, args.lock,
                       require_production_approval=args.require_production_approval)
        print(f"Audited {len(result['native_libraries'])} JNI libraries and staged "
              "them into the Flutter Android project.")
        print("Warning: real-device login and independent build provenance remain unverified.")
        return 0
    except (ValueError, OSError, KeyError, TypeError) as exc:
        print(f"ANDROID NATIVE TDLib INTEGRATION BLOCKED: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
