#!/usr/bin/env python3
"""Verify genuine *external* desktop release signatures without signing anything.

Requires an independent publisher identity/keyring. Never creates a certificate,
uses private keys, or claims that a signature alone proves Telegram E2E.
"""
from __future__ import annotations
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

HEX40=re.compile(r"^[0-9a-f]{40}$")
HEX64=re.compile(r"^[0-9a-f]{64}$")
TEAM=re.compile(r"^[A-Z0-9]{10}$")
FP=re.compile(r"^[A-F0-9]{40}$")


def sha256(path: Path) -> str:
    h=hashlib.sha256()
    with path.open("rb") as source:
        for part in iter(lambda:source.read(1024*1024),b""):
            h.update(part)
    return h.hexdigest()


def regular_file(path: Path) -> Path:
    if not path.is_file() or path.is_symlink() or path.stat().st_size==0:
        raise ValueError("Missing, empty or symlinked signed artifact")
    return path


def invoke(args: list[str]) -> str:
    proc=subprocess.run(args,capture_output=True,text=True,check=False,timeout=120)
    if proc.returncode:
        raise ValueError("OS signature verifier rejected artifact: "+Path(args[0]).name)
    return proc.stdout+"\n"+proc.stderr


def check_macos(app: Path,team_id: str) -> dict:
    if sys.platform!="darwin" or not TEAM.fullmatch(team_id):
        raise ValueError("macOS host and trusted 10-character Apple Team ID required")
    if not app.is_dir() or app.is_symlink():
        raise ValueError("Missing or symlinked macOS .app")
    bundle=regular_file(app/"Contents/Info.plist")
    dylib=regular_file(app/"Contents/Resources/resources/tdlib/libtdjson.dylib")
    invoke(["codesign","--verify","--deep","--strict","--verbose=2",str(app)])
    details=invoke(["codesign","-dv","--verbose=4",str(app)])
    if not re.search(r"TeamIdentifier="+re.escape(team_id)+r"(?:\s|$)",details):
        raise ValueError("Wrong macOS Developer ID TeamIdentifier")
    if "Developer ID Application:" not in details:
        raise ValueError("Ad hoc or non-distribution macOS signature")
    invoke(["spctl","--assess","--type","execute","--verbose=4",str(app)])
    # Strict distribution policy: require a stapled ticket that verifies offline.
    invoke(["xcrun","stapler","validate",str(app)])
    invoke(["codesign","--verify","--strict",str(dylib)])
    return {"platform":"macos","team_id":team_id,
            "tdlib_sha256":sha256(dylib),
            "signature_tools":["codesign --verify","spctl --assess","stapler validate"]}


def check_linux(archive: Path, signature: Path, keyring: Path,
                expected_keyring_sha256: str, signer_fingerprint: str) -> dict:
    if not HEX64.fullmatch(expected_keyring_sha256):
        raise ValueError("Pinned trusted GPG keyring SHA-256 required")
    if not FP.fullmatch(signer_fingerprint):
        raise ValueError("Full 40-hex trusted signer fingerprint required")
    for path in (archive,signature,keyring):
        regular_file(path)
    if sha256(keyring)!=expected_keyring_sha256:
        raise ValueError("Trusted GPG keyring does not match independent digest")
    if not archive.name.endswith((".tar.gz",".deb",".rpm",".AppImage")):
        raise ValueError("Not a recognized Linux distributable candidate")
    status=invoke(["gpgv","--status-fd","1","--keyring",str(keyring),str(signature),str(archive)])
    fingerprints=set(re.findall(r"(?m)^\[GNUPG:\] VALIDSIG ([0-9A-F]{40})\b",
                                status.upper().replace("[GNUPG:]","[GNUPG:]")))
    if fingerprints!={signer_fingerprint}:
        raise ValueError("Linux GPG signed artifact fingerprint mismatched")
    return {"platform":"linux","signer_fingerprint":signer_fingerprint,
            "signature_tool":"gpgv --status-fd 1","artifact_sha256":sha256(archive)}


def main() -> int:
    parser=argparse.ArgumentParser()
    parser.add_argument("--platform",choices=("macos","linux"),required=True)
    parser.add_argument("--commit",required=True)
    parser.add_argument("--app",type=Path)
    parser.add_argument("--team-id",default="")
    parser.add_argument("--archive",type=Path)
    parser.add_argument("--signature",type=Path)
    parser.add_argument("--keyring",type=Path)
    parser.add_argument("--keyring-sha256",default="")
    parser.add_argument("--signer-fingerprint",default="")
    parser.add_argument("--output",type=Path,required=True)
    a=parser.parse_args()
    try:
        if not HEX40.fullmatch(a.commit):
            raise ValueError("Full exact source SHA required")
        if a.platform=="macos":
            if not a.app:
                raise ValueError("Signed .app required")
            result=check_macos(a.app,a.team_id)
        else:
            if not all((a.archive,a.signature,a.keyring)):
                raise ValueError("Signed Linux archive, detached signature and trusted keyring required")
            result=check_linux(a.archive,a.signature,a.keyring,
                               a.keyring_sha256,a.signer_fingerprint)
        if a.output.exists() or a.output.is_symlink():
            raise ValueError("Refusing to overwrite existing signature evidence")
        report={"schema_version":1,"commit_sha":a.commit,
                "os_code_signature_verified":True,
                "physical_device_telegram_login_verified":False,
                "production_release_approved":False,
                "verification":result}
        a.output.write_text(json.dumps(report,indent=2)+"\n",encoding="utf8")
        print("Real desktop publisher signature verification passed for",a.platform)
        print("Physical device/account QA and independent dependency audit NOT verified.")
        return 0
    except (ValueError,OSError,subprocess.TimeoutExpired) as exc:
        print("SIGNED DESKTOP RELEASE BLOCKED:",str(exc),file=sys.stderr)
        return 1


if __name__=="__main__":
    raise SystemExit(main())
