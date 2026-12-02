#!/usr/bin/env python3
"""Fail-closed signed mobile package inspection. Never signs or fakes device QA.

Use on real independently signed release candidates only. A green result proves
the package structure, OS code signature and TDLib ABI, not Telegram login,
application security or production release authorization.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import plistlib
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

from mobile_tdlib_audit import audit_android, REQUIRED

SHA40 = re.compile(r"^[a-f0-9]{40}$")
SHA64 = re.compile(r"^[a-f0-9]{64}$")
APPLE_TEAM = re.compile(r"^[A-Z0-9]{10}$")
ABIS = ("arm64-v8a", "armeabi-v7a", "x86_64")
ELF_MACHINES = {"arm64-v8a": 183, "armeabi-v7a": 40, "x86_64": 62}
ROOT = Path(__file__).resolve().parents[1]
MAX_FILE_BYTES = 180 * 1024 * 1024
MAX_UNCOMPRESSED_BYTES = 1024 * 1024 * 1024


def sha256(path: Path) -> str:
    hasher = hashlib.sha256()
    with path.open("rb") as stream:
        for piece in iter(lambda: stream.read(1024 * 1024), b""):
            hasher.update(piece)
    return hasher.hexdigest()


def check_zip_paths(archive: zipfile.ZipFile) -> None:
    all_files = set()
    total = 0
    for entry in archive.infolist():
        path = PurePosixPath(entry.filename)
        if (entry.filename.startswith("/") or "\\" in entry.filename or
                ".." in path.parts or not entry.filename.strip() or
                path.as_posix() != entry.filename.rstrip("/")):
            raise ValueError("Unsafe mobile archive entry path")
        if entry.filename in all_files:
            raise ValueError("Duplicate mobile archive entry")
        all_files.add(entry.filename)
        # Unix symbolic links are not real files and must never be extracted.
        if entry.create_system == 3 and ((entry.external_attr >> 16) & 0o170000) == 0o120000:
            raise ValueError("Mobile archive symlink is prohibited")
        total += entry.file_size
        if entry.file_size > MAX_FILE_BYTES or total > MAX_UNCOMPRESSED_BYTES:
            raise ValueError("Mobile archive exceeds inspection limits")


def execute(argv: list[str]) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(argv, capture_output=True, text=True, timeout=120,
                            check=False)
    if result.returncode:
        raise ValueError("Native platform signature/ABI verifier failed: " +
                         Path(argv[0]).name)
    return result


def check_android(path: Path, expected_cert: str) -> dict:
    if not SHA64.fullmatch(expected_cert):
        raise ValueError("Trusted Android signing certificate SHA-256 required")
    if not zipfile.is_zipfile(path):
        raise ValueError("Android artifact is not an APK ZIP")
    with tempfile.TemporaryDirectory(prefix="dyrak-native-apk-") as work:
        stage = Path(work)
        with zipfile.ZipFile(path) as archive:
            check_zip_paths(archive)
            present = set(archive.namelist())
            required = {f"lib/{abi}/libtdjson.so" for abi in ABIS}
            if not required.issubset(present):
                raise ValueError("APK is missing official native TDLib for three Android ABIs")
            for name in present:
                parts = PurePosixPath(name).parts
                if len(parts) == 3 and parts[0] == "lib" and parts[1] in ABIS and name.endswith(".so"):
                    target = stage / parts[1] / parts[2]
                    target.parent.mkdir(parents=True, exist_ok=True)
                    with archive.open(name) as source, target.open("wb") as out:
                        shutil.copyfileobj(source, out, length=1024 * 1024)

        lock = json.loads((ROOT / "mobile/native/tdlib.lock.json").read_text())
        audited = audit_android(stage, lock)
        for item in audited:
            if item["path"].endswith("/libtdjson.so") and not item["sha256"]:
                raise ValueError("Native TDLib digest missing")
        # apksigner verifies actual APK signing blocks and the printed cert hash.
        result = execute(["apksigner", "verify", "--verbose", "--print-certs", str(path)])
        certificates = set(re.findall(
            r"Signer #\d+ certificate SHA-256 digest:\s*([a-fA-F0-9]{64})",
            result.stdout + "\n" + result.stderr,
        ))
        if certificates != {expected_cert}:
            raise ValueError("APK signer does not match independently pinned publisher certificate")
        return {"platform": "android", "native_files": audited,
                "signer_cert_sha256": expected_cert,
                "signature_tool": "apksigner verify"}


def check_ios(path: Path, expected_team_id: str) -> dict:
    if not APPLE_TEAM.fullmatch(expected_team_id):
        raise ValueError("Trusted Apple Developer Team ID required")
    if not zipfile.is_zipfile(path):
        raise ValueError("iOS release candidate must be a real signed IPA ZIP")
    with tempfile.TemporaryDirectory(prefix="dyrak-native-ipa-") as work:
        base = Path(work)
        with zipfile.ZipFile(path) as archive:
            check_zip_paths(archive)
            names = set(archive.namelist())
            binary = "Payload/Runner.app/Runner"
            bundle_path = "Payload/Runner.app/Frameworks/libtdjson.framework"
            required = {binary, "Payload/Runner.app/embedded.mobileprovision",
                        bundle_path + "/Info.plist", bundle_path + "/libtdjson"}
            if not required.issubset(names):
                raise ValueError("Unsigned .app ZIP or incomplete IPA, not a signed device IPA")
            for item in archive.infolist():
                if item.is_dir():
                    continue
                destination = base / item.filename
                destination.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(item) as source, destination.open("wb") as target:
                    shutil.copyfileobj(source, target, length=1024 * 1024)
        app = base / "Payload/Runner.app"
        exe = app / "Runner"
        with exe.open("rb") as binary_stream:
            magic = binary_stream.read(4)
        if magic not in (
            b"\xcf\xfa\xed\xfe", b"\xfe\xed\xfa\xcf",
            b"\xca\xfe\xba\xbe", b"\xbe\xba\xfe\xca",
        ):
            raise ValueError("iOS app executable is not Mach-O")
        execute(["codesign", "--verify", "--deep", "--strict", "--verbose=2", str(app)])
        details = execute(["codesign", "-dv", "--verbose=4", str(app)])
        match = re.search(r"TeamIdentifier=([A-Z0-9]+)",
                          details.stdout + "\n" + details.stderr)
        if not match or match.group(1) != expected_team_id:
            raise ValueError("iOS app is not signed by the expected Apple Developer Team")
        # The framework owns the C exports; Runner itself is not the library.
        framework = app / "Frameworks/libtdjson.framework"
        try:
            with (framework / "Info.plist").open("rb") as info:
                bundle = plistlib.load(info)
        except plistlib.InvalidFileException as error:
            raise ValueError("Invalid TDLib framework Info.plist") from error
        if not isinstance(bundle, dict) or (bundle.get("CFBundlePackageType"),
                bundle.get("CFBundleExecutable")) != ("FMWK", "libtdjson"):
            raise ValueError("Invalid TDLib framework bundle metadata")
        native = framework / "libtdjson"
        with native.open("rb") as binary_stream:
            native_magic = binary_stream.read(4)
        if native_magic not in (
            b"\xcf\xfa\xed\xfe", b"\xfe\xed\xfa\xcf",
            b"\xca\xfe\xba\xbe", b"\xbe\xba\xfe\xca",
        ):
            raise ValueError("Embedded iOS TDLib is not a Mach-O framework binary")
        execute(["codesign", "--verify", "--strict", "--verbose=2", str(framework)])
        linked_team = execute(["codesign", "-dv", "--verbose=4", str(framework)])
        match = re.search(r"TeamIdentifier=([A-Z0-9]+)",
                          linked_team.stdout + "\n" + linked_team.stderr)
        if not match or match.group(1) != expected_team_id:
            raise ValueError("Embedded TDLib is not signed by expected Apple Developer Team")
        arches = execute(["lipo", "-archs", str(native)]).stdout.split()
        if "arm64" not in arches:
            raise ValueError("Signed iPhone TDLib framework lacks ARM64")
        symbols = execute(["nm", "-gU", str(native)])
        exported = set(re.findall(
            r"\b_(td_create_client_id|td_send|td_receive)\b",
            symbols.stdout,
        ))
        if exported != REQUIRED:
            raise ValueError("Signed iOS TDLib framework lacks official JSON C exports")
        return {"platform": "ios", "team_id": expected_team_id,
                "signature_tool": "codesign --verify",
                "native_library_sha256": sha256(native),
                "native_architectures": arches,
                "native_symbols": sorted(exported)}


def inspect(path: Path, platform: str, commit: str,
            *, certificate: str = "", team_id: str = "") -> dict:
    if not SHA40.fullmatch(commit):
        raise ValueError("Exact 40-hex Git commit required")
    if not path.is_file() or path.is_symlink() or not path.stat().st_size:
        raise ValueError("Missing, symlinked or empty mobile release artifact")
    if platform == "android":
        result = check_android(path, certificate)
    elif platform == "ios":
        result = check_ios(path, team_id)
    else:
        raise ValueError("Platform must be android or ios")
    return {
        "schema_version": 1,
        "source_commit": commit,
        "artifact": path.name,
        "artifact_sha256": sha256(path),
        "signature_verified": True,
        "native_tdlib_linkage_checked": True,
        "physical_device_qa_verified": False,
        "production_release_approved": False,
        "inspection": result,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--platform", choices=("android", "ios"), required=True)
    parser.add_argument("--artifact", type=Path, required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--expected-android-cert-sha256", default="")
    parser.add_argument("--expected-apple-team-id", default="")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    try:
        result = inspect(args.artifact, args.platform, args.commit,
                         certificate=args.expected_android_cert_sha256,
                         team_id=args.expected_apple_team_id)
        if args.output.exists():
            raise ValueError("Refusing to overwrite existing signature evidence")
        args.output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf8")
        print(f"Real signature and native TDLib ABI check PASS for {args.platform}.")
        print("Physical device E2E and independent security audit still required.")
        return 0
    except (OSError, ValueError, zipfile.BadZipFile, subprocess.TimeoutExpired) as exc:
        print("SIGNED MOBILE RELEASE BLOCKED: " + str(exc), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
