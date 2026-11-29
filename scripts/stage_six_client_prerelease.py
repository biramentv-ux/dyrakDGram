#!/usr/bin/env python3
"""Unpack ONLY a validated six-client official TDLib developer candidate.

Never accepts PR artifacts, silently signs software, or confers production QA.
Caller MUST independently select exact-main workflow runs and verify run IDs.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import sys
import zipfile

VERSION = "v0.5.0-alpha.2"
SHA40 = re.compile(r"^[a-f0-9]{40}$")
HEX64 = re.compile(r"^[a-f0-9]{64}$")
PLATFORMS = ("windows", "linux", "macos", "android", "ios", "web")
RELEASE_FLAGS = (
    "production_release_approved",
    "signed_release",
    "real_telegram_accounts_verified",
    "physical_device_qa_verified",
    "independent_dependency_audit_verified",
)
MAX_MANIFEST = 2 * 1024 * 1024


def _digest(fileobj) -> tuple[str, int]:
    h = hashlib.sha256()
    size = 0
    while chunk := fileobj.read(1024 * 1024):
        h.update(chunk)
        size += len(chunk)
    return h.hexdigest(), size


def _valid_zip_names(bundle: zipfile.ZipFile) -> None:
    names = bundle.namelist()
    if len(names) != len(set(names)):
        raise ValueError("Duplicate ZIP member names")
    for item in bundle.infolist():
        name = item.filename
        parsed = PurePosixPath(name)
        if (not name or name.startswith("/") or "\\" in name or
                parsed.is_absolute() or any(p in (".", "..", "") for p in parsed.parts)):
            raise ValueError("Unsafe ZIP path")
        fmt = stat.S_IFMT(item.external_attr >> 16)
        if fmt not in (0, stat.S_IFREG, stat.S_IFDIR):
            raise ValueError("Symlink or special ZIP entry refused")


def _one(records: list[dict], platform: str, filename_re: str) -> dict:
    matches = [r for r in records if r["platform"] == platform and
               re.fullmatch(filename_re, PurePosixPath(r["file"]).name, re.IGNORECASE)]
    if len(matches) != 1:
        raise ValueError("Missing or duplicate actual " + platform + " developer binary")
    return matches[0]


def stage_release(bundle_path: Path, output: Path, source_sha: str) -> dict:
    if not SHA40.fullmatch(source_sha):
        raise ValueError("Full exact main Git SHA required")
    if not bundle_path.is_file() or bundle_path.is_symlink() or bundle_path.stat().st_size == 0:
        raise ValueError("Verified candidate archive missing")
    if output.exists() or output.is_symlink():
        raise ValueError("Refuse to overwrite a previous release stage")
    if output.resolve().is_relative_to(bundle_path.parent.resolve()):
        # GitHub Actions should use a separate staging directory, not the
        # source download directory, to avoid recursion/mixing artifacts.
        pass
    with zipfile.ZipFile(bundle_path, "r") as zf:
        _valid_zip_names(zf)
        info = zf.getinfo("CANDIDATE_MANIFEST.json")
        if info.file_size > MAX_MANIFEST:
            raise ValueError("Candidate manifest size is unreasonable")
        manifest = json.loads(zf.read("CANDIDATE_MANIFEST.json"))
        if (manifest.get("schema_version") != 1 or
                manifest.get("source_commit") != source_sha or
                manifest.get("platforms") != list(PLATFORMS) or
                manifest.get("release_kind") != "unsigned-developer-candidate" or
                any(manifest.get(k) is not False for k in RELEASE_FLAGS)):
            raise ValueError("Candidate source SHA or honest nonproduction claims mismatched")
        records = manifest.get("artifacts")
        if not isinstance(records, list) or len(records) < 8:
            raise ValueError("Six-platform native binary manifest incomplete")
        path_map: dict[str, dict] = {}
        for record in records:
            if (not isinstance(record, dict) or
                    record.get("platform") not in PLATFORMS or
                    not isinstance(record.get("file"), str) or
                    not record["file"].startswith(record["platform"] + "/") or
                    not HEX64.fullmatch(record.get("sha256", "")) or
                    type(record.get("bytes")) is not int or record["bytes"] <= 0 or
                    record["file"] in path_map):
                raise ValueError("Malformed or duplicate native artifact manifest entry")
            path_map[record["file"]] = record
            try:
                member = zf.getinfo(record["file"])
            except KeyError as ex:
                raise ValueError("Missing native file despite success claim") from ex
            if member.is_dir() or member.file_size != record["bytes"]:
                raise ValueError("Declared native artifact size mismatched")
            with zf.open(member) as stream:
                actual, size = _digest(stream)
            if size != record["bytes"] or actual != record["sha256"]:
                raise ValueError("Actual native package SHA256 mismatched")
        data_files = [x for x in zf.namelist() if not x.endswith("/")]
        if set(data_files) != set(path_map) | {"CANDIDATE_MANIFEST.json", "SHA256SUMS"}:
            raise ValueError("Unmanifested or hidden native candidate assets")
        checksums = zf.read("SHA256SUMS").decode("utf8")
        expected_checksums = "".join(
            f"{r['sha256']}  {r['file']}\n" for r in sorted(records, key=lambda x: x["file"])
        )
        if checksums != expected_checksums:
            raise ValueError("Native candidate checksums are inconsistent")
        short = source_sha[:12]
        selected = [
            _one(records, "windows", r".*\.exe"),
            _one(records, "linux", r".*\.tar\.gz"),
            _one(records, "macos",
                 rf"dyrakDGram-macos-native-TDLib-{short}-NOT-SIGNED-NO-REAL-ACCOUNT\.zip"),
            _one(records, "android",
                 rf"dyrakDGram-android-TDLib-{short}-DEBUG-NO-REAL-ACCOUNT\.apk"),
            _one(records, "ios",
                 rf"dyrakDGram-ios-device-TDLib-{short}-NOT-SIGNED-NO-REAL-ACCOUNT\.zip"),
            _one(records, "web", rf"dyrakDGram-web-TDWeb-{short}\.zip"),
        ]
        _one(records, "ios",
             rf"dyrakDGram-ios-simulator-TDLib-{short}-NOT-SIGNED-NO-REAL-ACCOUNT\.zip")
        _one(records, "ios", rf"official-tdlib-ios-xcframework-{short}\.zip")
        output.mkdir(parents=True)
        public = []
        for record in selected:
            platform = record["platform"]
            original_name = PurePosixPath(record["file"]).name
            label = f"dyrakDGram-{VERSION}-{platform}-UNSIGNED-{original_name}"
            dest = output / label
            if dest.exists():
                raise ValueError("Duplicate direct release download name")
            with zf.open(record["file"]) as source, dest.open("xb") as target:
                shutil.copyfileobj(source, target, length=1024 * 1024)
            actual, size = _digest(dest.open("rb"))
            if (actual, size) != (record["sha256"], record["bytes"]):
                raise ValueError("Direct release download SHA does not match original")
            public.append({"platform": platform, "file": label,
                           "sha256": actual, "bytes": size})
        copied = output / bundle_path.name
        shutil.copy2(bundle_path, copied)
        bundle_sha, bundle_size = _digest(copied.open("rb"))
        # No report contains any real Telegram account, OTP or signer's private key.
        report = {
            "schema_version": 1,
            "version": VERSION,
            "source_commit": source_sha,
            "release_kind": "UNSIGNED_DEVELOPER_PREVIEW_NOT_PRODUCTION",
            "platforms": list(PLATFORMS),
            "direct_downloads": public,
            "complete_archive": {
                "file": copied.name,
                "sha256": bundle_sha,
                "bytes": bundle_size
            },
            **{k: False for k in RELEASE_FLAGS},
            "ios_ipa_installable_on_physical_iphone": False,
            "real_telegram_e2e_independently_verified": False,
        }
        (output / "DEVELOPER_PREVIEW_MANIFEST.json").write_text(
            json.dumps(report, ensure_ascii=False, sort_keys=True, indent=2) + "\n",
            encoding="utf8",
        )
        checks = [(r["file"], r["sha256"]) for r in public]
        checks.append((copied.name, bundle_sha))
        (output / "SHA256SUMS").write_text(
            "".join(f"{digest}  {name}\n" for name, digest in checks),
            encoding="utf8")
        return report


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--candidate", type=Path, required=True)
    p.add_argument("--output", type=Path, required=True)
    p.add_argument("--commit", required=True)
    options = p.parse_args()
    try:
        result = stage_release(options.candidate, options.output, options.commit)
        print("Verified exactly six different developer downloads.",
              "This is NOT a signed Telegram production release.")
        print(json.dumps({"version": result["version"], "sha": result["source_commit"],
                          "production_release_approved": False}))
        return 0
    except (ValueError, OSError, KeyError, json.JSONDecodeError, zipfile.BadZipFile) as error:
        print("UNSIGNED SIX-CLIENT PRERELEASE BLOCKED:",
              type(error).__name__, str(error), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
