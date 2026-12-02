#!/usr/bin/env python3
"""Select exact-main CI evidence and package a six-client *unsigned developer* candidate.

No release publishing, signing, real-account verification or provenance claims.
Only completed successful push workflows for the EXACT 40-char main SHA qualify.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys
import zipfile

SHA40 = re.compile(r"^[0-9a-f]{40}$")
WORKFLOWS = {
    "windows_android": "Official native TDLib Windows and Android builds (developer only)",
    "linux": "Pinned official TDLib Linux native ABI + executable preview",
    "apple": "Official pinned TDLib Apple ABI and native developer previews",
    "browser": "Telegram Browser TDWeb checks",
}
REQUIRED_ARTIFACTS = {
    "windows": "windows-x64-official-TDLib-unsigned-{sha}",
    "linux": "native-official-tdlib-linux-x64-{sha}",
    "macos": "macos-official-tdlib-unsigned-{sha}",
    "android": "android-official-TDLib-3abi-debug-{sha}",
    "ios": "ios-official-tdlib-unsigned-{sha}",
}
TARGETS = ("windows", "linux", "macos", "android", "ios", "web")
PREVIEW_ONLY = {
    "release_kind": "unsigned-developer-candidate",
    "production_release_approved": False,
    "signed_release": False,
    "real_telegram_accounts_verified": False,
    "physical_device_qa_verified": False,
    "independent_dependency_audit_verified": False,
}


def select_successful_runs(snapshot: dict, sha: str) -> dict[str, int]:
    if not SHA40.fullmatch(sha):
        raise ValueError("Exact lowercase 40-character commit SHA required")
    runs = snapshot.get("workflow_runs")
    if not isinstance(runs, list):
        raise ValueError("GitHub Actions workflow_runs snapshot missing")
    selected: dict[str, int] = {}
    for key, name in WORKFLOWS.items():
        matches = [
            run for run in runs
            if run.get("name") == name and run.get("head_sha") == sha
            and run.get("event") == "push" and run.get("head_branch") == "main"
            and type(run.get("id")) is int
        ]
        if not matches:
            raise ValueError(f"Missing completed successful exact-main native CI: {name}")
        # An older success must NEVER mask a newer failed, cancelled or
        # still-running native attempt for the same source commit.
        matches.sort(key=lambda x: (x["id"], x.get("run_attempt", 0)), reverse=True)
        latest = matches[0]
        if latest.get("status") != "completed" or latest.get("conclusion") != "success":
            raise ValueError(f"Latest native CI is not successful for exact-main SHA: {name}")
        selected[key] = latest["id"]
    return selected


def _safe_files(root: Path) -> list[Path]:
    files: list[Path] = []
    for here, dirs, names in os.walk(root, followlinks=False):
        for name in dirs + names:
            path = Path(here) / name
            mode = path.lstat().st_mode
            if stat.S_ISLNK(mode) or not (stat.S_ISDIR(mode) or stat.S_ISREG(mode)):
                raise ValueError(f"Unsafe package entry (symlink/special file): {path}")
        for name in names:
            path = Path(here) / name
            if stat.S_ISREG(path.lstat().st_mode):
                if path.stat().st_size == 0:
                    raise ValueError(f"Empty release artifact: {path}")
                files.append(path)
    return files


def _one(paths: list[Path], pattern: str, target: str) -> Path:
    found = [p for p in paths if re.fullmatch(pattern, p.name, flags=re.IGNORECASE)]
    if len(found) != 1:
        raise ValueError(f"Expected exactly one verified {target} artifact, found {len(found)}")
    return found[0]


def _hash(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _feature_inventory() -> dict:
    """Copy declared coverage, never turn a catalogue item into release evidence."""
    root = Path(__file__).resolve().parents[1]
    matrix_path = "shared/community_feature_matrix.json"
    plugins_path = "shared/plugins/release_scope.json"
    matrix = json.loads((root / matrix_path).read_text(encoding="utf-8"))
    scope = json.loads((root / plugins_path).read_text(encoding="utf-8"))
    features = matrix["features"]
    entries = scope["entries"]
    if len(features) != matrix["count"] or len(entries) != scope["catalog_claim_count"]:
        raise ValueError("Incomplete feature inventory")
    if len({item["id"] for item in features}) != len(features) or len({
        item["legacy_id"] for item in entries
    }) != len(entries):
        raise ValueError("Duplicate feature inventory ID")
    return {
        "kind": "catalogue-not-runtime-evidence",
        "feature_source": matrix_path,
        "plugin_source": plugins_path,
        "community_features": [
            {key: item[key] for key in ("id", "label", "status")} for item in features
        ],
        "plugin_catalogue": [
            {key: item[key] for key in (
                "legacy_id", "name", "canonical_delivery_id", "decision",
                "implementation_status", "counts_as_distinct_delivery",
            )} for item in entries
        ],
    }


def build_candidate(stage: Path, output: Path, sha: str) -> dict:
    if not SHA40.fullmatch(sha):
        raise ValueError("Exact commit SHA required")
    if not stage.is_dir():
        raise ValueError("Verified downloaded native artifact stage missing")
    if output.exists():
        raise ValueError("Refusing to overwrite any previous release-candidate archive")
    if output.resolve().is_relative_to(stage.resolve()):
        raise ValueError("Candidate output may not be inside source stage")
    by_target: dict[str, list[Path]] = {}
    for target in TARGETS:
        root = stage / target
        if not root.is_dir() or root.is_symlink():
            raise ValueError(f"Missing actual {target} build directory")
        by_target[target] = _safe_files(root)
        if not by_target[target]:
            raise ValueError(f"Empty {target} artifact directory")

    short = sha[:12]
    expected = {
        "windows": rf".*\.exe",
        "linux": rf".*\.tar\.gz",
        "macos": rf"dyrakDGram-macos-native-TDLib-{short}-NOT-SIGNED-NO-REAL-ACCOUNT\.zip",
        "android": rf"dyrakDGram-android-TDLib-{short}-DEBUG-NO-REAL-ACCOUNT\.apk",
        "ios": rf"dyrakDGram-ios-device-TDLib-{short}-NOT-SIGNED-NO-REAL-ACCOUNT\.zip",
        "web": rf"dyrakDGram-web-TDWeb-{short}\.zip",
    }
    for target in TARGETS:
        _one(by_target[target], expected[target], target)
    # iOS simulator is a separate, additional artifact: never substitute it
    # for the (also unsigned) physical-device-targeted iOS binary.
    _one(by_target["ios"],
         rf"dyrakDGram-ios-simulator-TDLib-{short}-NOT-SIGNED-NO-REAL-ACCOUNT\.zip",
         "ios simulator")
    _one(by_target["ios"], rf"official-tdlib-ios-xcframework-{short}\.zip", "iOS XCFramework")

    records = []
    for target in TARGETS:
        for file in by_target[target]:
            relative = file.relative_to(stage)
            if not all(part not in ("", ".", "..") for part in relative.parts):
                raise ValueError("Unsafe path in candidate")
            records.append({"platform": target,
                            "file": str(relative).replace("\\", "/"),
                            "sha256": _hash(file),
                            "bytes": file.stat().st_size})
    records.sort(key=lambda item: item["file"])
    manifest = {
        "schema_version": 1,
        "source_commit": sha,
        "platforms": list(TARGETS),
        "artifacts": records,
        "feature_inventory": _feature_inventory(),
        **PREVIEW_ONLY,
        "warning": "NOT SIGNED OR DISTRIBUTABLE. No real Telegram account, production security, or device QA.",
    }
    checksums = "".join(f"{r['sha256']}  {r['file']}\n" for r in records)
    # Do not unpack/run any native library while composing the candidate.
    output.parent.mkdir(parents=True, exist_ok=True)
    import io
    try:
        with zipfile.ZipFile(output, "x", compression=zipfile.ZIP_STORED, allowZip64=True) as bundle:
            for record in records:
                bundle.write(stage / record["file"], arcname=record["file"])
            bundle.writestr("CANDIDATE_MANIFEST.json", json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")
            bundle.writestr("SHA256SUMS", checksums)
        with zipfile.ZipFile(output) as bundle:
            names = bundle.namelist()
            if len(names) != len(records) + 2 or len(names) != len(set(names)):
                raise ValueError("Invalid or duplicate candidate archive members")
            if bundle.testzip() is not None:
                raise ValueError("Candidate ZIP CRC validation failed")
    except Exception:
        output.unlink(missing_ok=True)
        raise
    return manifest


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--commit", required=True)
    p.add_argument("--snapshot", type=Path)
    p.add_argument("--selection", type=Path)
    p.add_argument("--stage", type=Path)
    p.add_argument("--output", type=Path)
    args = p.parse_args()
    try:
        if args.snapshot and args.selection:
            selected = select_successful_runs(json.loads(args.snapshot.read_text()), args.commit)
            args.selection.write_text(json.dumps(selected, indent=2)+"\n")
            print("All four required native+browser workflows completed SUCCESS on exact main SHA")
        elif args.stage and args.output:
            m = build_candidate(args.stage, args.output, args.commit)
            print("Six-platform unsigned developer candidate packaged:",
                  len(m["artifacts"]), "files; production_release_approved=false")
        else:
            raise ValueError("Use --snapshot/--selection OR --stage/--output")
    except (ValueError, OSError, KeyError, json.JSONDecodeError, zipfile.BadZipFile) as e:
        print("SIX-CLIENT CANDIDATE BLOCKED:", str(e), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
