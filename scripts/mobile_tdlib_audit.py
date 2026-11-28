#!/usr/bin/env python3
"""Fail-closed TDLib native provenance check and provisional SPDX manifest.

Does not replace binary/license security review or controlled on-device tests.
"""
from __future__ import annotations

import argparse
import datetime
import hashlib
import json
import pathlib
import re
import shutil
import struct
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
LOCK = ROOT / "mobile/native/tdlib.lock.json"
ELF_MACHINES = {"arm64-v8a": 183, "armeabi-v7a": 40, "x86_64": 62}
REQUIRED = {"td_create_client_id", "td_send", "td_receive"}


def digest(path: pathlib.Path) -> str:
    result = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            result.update(chunk)
    return result.hexdigest()


def validate_lock(lock: dict) -> None:
    src = lock["source"]
    if src["repository"] != "https://github.com/tdlib/td.git":
        raise ValueError("Upstream source is not the official TDLib repository")
    for name in ("revision", "git_tree"):
        if not re.fullmatch(r"[0-9a-f]{40}", src[name]):
            raise ValueError(f"Invalid locked {name}")
    if set(lock["interfaces"]) != REQUIRED:
        raise ValueError("Required official JSON exports mismatch")
    if set(lock["android"]["abis"]) != set(ELF_MACHINES):
        raise ValueError("Android ABI support is incomplete")


def elf_machine(path: pathlib.Path) -> int:
    with path.open("rb") as handle:
        data = handle.read(24)
    if len(data) < 20 or data[:4] != b"\x7fELF":
        raise ValueError(f"Not an ELF shared object: {path}")
    if data[4] != 2 and data[4] != 1:
        raise ValueError("Unsupported ELF class")
    if data[5] not in (1, 2):
        raise ValueError("Unsupported ELF endianness")
    return struct.unpack("<H" if data[5] == 1 else ">H", data[18:20])[0]


def exported_symbols(path: pathlib.Path, platform: str) -> set[str]:
    if platform == "android":
        commands = [["readelf", "--dyn-syms", "--wide", str(path)]]
    else:
        commands = [["nm", "-gU", str(path)]]
    for command in commands:
        if not shutil.which(command[0]):
            raise ValueError(f"Missing native audit tool: {command[0]}")
        completed = subprocess.run(command, capture_output=True, text=True,
                                   check=False, timeout=60)
        if completed.returncode:
            raise ValueError(f"Native symbol audit failed: {path.name}")
        found = set(re.findall(r"\b(td_create_client_id|td_send|td_receive)\b",
                               completed.stdout))
        if platform == "android":
            # reject undefined imports; verify the exports are defined.
            defined = set()
            for line in completed.stdout.splitlines():
                for symbol in REQUIRED:
                    if re.search(rf"\b{symbol}\b", line) and " UND " not in line:
                        defined.add(symbol)
            found = defined
        return found
    return set()


SYSTEM_ANDROID_SONAMES = {
    "libc.so", "libm.so", "libdl.so", "liblog.so", "libz.so",
    "libandroid.so", "libEGL.so", "libGLESv2.so", "libjnigraphics.so",
}


def required_shared_libraries(path: pathlib.Path) -> set[str]:
    if not shutil.which("readelf"):
        raise ValueError("readelf is mandatory for native dependency checks")
    completed = subprocess.run(["readelf", "-d", str(path)],
                               capture_output=True, text=True,
                               check=False, timeout=60)
    if completed.returncode:
        raise ValueError(f"Unable to inspect shared dependencies: {path.name}")
    return set(re.findall(r"\\(NEEDED\\).*?\\[([^]]+)\\]", completed.stdout))


def audit_android(root: pathlib.Path, lock: dict) -> list[dict]:
    files = []
    for abi in lock["android"]["abis"]:
        folder = root / abi
        library = folder / lock["android"]["soname"]
        if not library.is_file():
            raise ValueError(f"Missing required ABI: {library}")
        local_names = {entry.name for entry in folder.iterdir()
                       if entry.is_file() and entry.suffix == ".so"}
        for entry in sorted(folder.iterdir()):
            if entry.is_symlink():
                raise ValueError(f"Symlink prohibited in native library folder: {entry}")
            if not entry.is_file() or entry.suffix != ".so":
                continue
            unresolved = required_shared_libraries(entry) - local_names - SYSTEM_ANDROID_SONAMES
            if unresolved:
                raise ValueError(f"Unbundled native dependencies for {abi}: "
                                 f"{sorted(unresolved)}")
            expected = ELF_MACHINES[abi]
            actual = elf_machine(entry)
            if actual != expected:
                raise ValueError(f"ELF machine mismatch for {entry}: {actual} != {expected}")
            if entry.name == lock["android"]["soname"]:
                missing = REQUIRED - exported_symbols(entry, "android")
                if missing:
                    raise ValueError(f"Required native JSON exports missing: {sorted(missing)}")
            files.append({"path": str(entry.relative_to(root)), "sha256": digest(entry),
                          "size": entry.stat().st_size, "abi": abi})
    return files


def audit_ios_runner(binary: pathlib.Path) -> dict:
    # Validate actual Runner executable exported symbols, NOT merely a .a file.
    if not binary.is_file():
        raise ValueError("Real linked iOS Runner executable not found")
    with binary.open("rb") as handle:
        magic = handle.read(4)
    if magic not in (b"\xcf\xfa\xed\xfe", b"\xfe\xed\xfa\xcf",
                     b"\xca\xfe\xba\xbe", b"\xbe\xba\xfe\xca"):
        raise ValueError("iOS Runner executable is not Mach-O")
    missing = REQUIRED - exported_symbols(binary, "ios")
    if missing:
        raise ValueError(f"iOS Runner lacks externally visible TDLib symbols: {sorted(missing)}")
    return {"path": str(binary), "sha256": digest(binary), "size": binary.stat().st_size,
            "platform": "ios"}


def spdx(lock: dict, files: list[dict]) -> dict:
    src = lock["source"]
    packages = [{
        "name": "TDLib", "SPDXID": "SPDXRef-TDLib",
        "versionInfo": src["version"],
        "downloadLocation": src["upstream_commit"],
        "licenseConcluded": "NOASSERTION",
        "licenseDeclared": src["license"],
        "filesAnalyzed": False,
        "sourceInfo": "Pinned upstream Git commit " + src["revision"],
    }]
    for index, dependency in enumerate(lock["external_dependencies"]):
        packages.append({
            "name": dependency["name"],
            "SPDXID": f"SPDXRef-External{index}",
            "versionInfo": dependency["version"],
            "downloadLocation": "NOASSERTION",
            "licenseConcluded": "NOASSERTION",
            "filesAnalyzed": False,
        })
    return {
        "spdxVersion": "SPDX-2.3",
        "dataLicense": "CC0-1.0",
        "SPDXID": "SPDXRef-DOCUMENT",
        "name": "dyrakDGram-mobile-TDLib-provisional",
        "documentNamespace": "https://dyrakarmy.eu/sbom/tdlib/" + src["revision"],
        "creationInfo": {
            "created": datetime.datetime.now(datetime.timezone.utc)
                .strftime("%Y-%m-%dT%H:%M:%SZ"),
            "creators": ["Tool: mobile_tdlib_audit.py"],
        },
        "packages": packages,
        "relationships": [
            {
                "spdxElementId": "SPDXRef-DOCUMENT",
                "relationshipType": "DESCRIBES",
                "relatedSpdxElement": "SPDXRef-TDLib",
            },
        ] + [
            {
                "spdxElementId": "SPDXRef-TDLib",
                "relationshipType": "CONTAINS",
                "relatedSpdxElement": f"SPDXRef-File{index}",
            } for index, _ in enumerate(files)
        ],
        "files": [{
            "fileName": entry["path"],
            "SPDXID": f"SPDXRef-File{index}",
            "checksums": [{"algorithm": "SHA256", "checksumValue": entry["sha256"]}],
            "licenseConcluded": "NOASSERTION",
            "copyrightText": "NOASSERTION",
        } for index, entry in enumerate(files)],
        "documentComment": "PROVISIONAL SBOM ONLY: static dependencies, binary reproducibility, "
                   "licenses, signing and on-device security review are not independently audited.",
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--lock", type=pathlib.Path, default=LOCK)
    parser.add_argument("--android-jni", type=pathlib.Path)
    parser.add_argument("--ios-runner", type=pathlib.Path)
    parser.add_argument("--out", type=pathlib.Path)
    parser.add_argument("--check-lock", action="store_true")
    args = parser.parse_args()
    try:
        lock = json.loads(args.lock.read_text(encoding="utf-8"))
        validate_lock(lock)
        files = []
        if args.android_jni:
            files.extend(audit_android(args.android_jni, lock))
        if args.ios_runner:
            files.append(audit_ios_runner(args.ios_runner))
        if not args.check_lock and not files:
            raise ValueError("No native libraries to audit; source-only is not a binary audit")
        if args.out:
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_text(json.dumps({
                "source_revision": lock["source"]["revision"],
                "source_git_tree": lock["source"]["git_tree"],
                "binary_manifest": files,
                "audit_status": "provisional; native integration not E2E verified",
                "sbom": spdx(lock, files),
            }, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"Source pin validated; {len(files)} native binaries checked.")
        if files:
            print("PROVISIONAL: static dependency/license review and device tests outstanding.")
    except (OSError, ValueError, KeyError, subprocess.TimeoutExpired) as error:
        print(f"Native TDLib audit FAILED: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
