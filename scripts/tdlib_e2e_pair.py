#!/usr/bin/env python3
"""Cross-check TWO independently recorded real TDLib test-DC headless probes.

This verifier NEVER contacts Telegram, never creates an account or a physical
device receipt. A consistent pair means its submitted records agree, NOT that
the records are independently authenticated or that native GUI/mobile worked.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import math
import os
from pathlib import Path
import re
import stat
import sys

SHA256 = re.compile(r"^[0-9a-f]{64}$")
KEYS = frozenset((
    "mode", "test_dc", "tdlib_sha256", "auth_ready",
    "message_send_succeeded", "message_received", "completed_utc",
    "elapsed_seconds", "evidence_schema_version", "evidence_kind",
    "account_fingerprint", "peer_fingerprint", "state_directory_fingerprint",
    "marker_sha256",
))
MAX_RECEIPT_BYTES = 16 * 1024
MAX_RECEIPT_AGE = timedelta(hours=24)
MAX_COMPLETION_GAP = timedelta(minutes=15)


def _unique_keys(pairs: list[tuple[str, object]]) -> dict:
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("Duplicate JSON fields in headless evidence")
        result[key] = value
    return result


def _canonical_regular(path: Path) -> None:
    if not path.is_absolute() or path != path.resolve(strict=True) or path.is_symlink():
        raise ValueError("Evidence must be a canonical absolute non-symlink file")
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or not 1 <= info.st_size <= MAX_RECEIPT_BYTES:
        raise ValueError("Invalid receipt type or size")
    if os.name != "nt" and stat.S_IMODE(info.st_mode) & 0o077:
        raise ValueError("Private evidence receipt must be owner-only (chmod 600)")


def read_receipt(path: Path) -> tuple[dict, str]:
    _canonical_regular(path)
    raw = path.read_bytes()
    if len(raw) > MAX_RECEIPT_BYTES:
        raise ValueError("Receipt larger than the allowed private evidence limit")
    document = json.loads(raw, object_pairs_hook=_unique_keys,
                          parse_constant=lambda _: (_ for _ in ()).throw(
                              ValueError("Invalid non-finite JSON number")))
    if not isinstance(document, dict) or set(document) != KEYS:
        raise ValueError("Unexpected fields in E2E receipt; refuse personal data or old schema")
    return document, hashlib.sha256(raw).hexdigest()


def _validate_receipt(data: dict, mode: str, now: datetime) -> datetime:
    if data.get("evidence_schema_version") != 2 or type(data["evidence_schema_version"]) is not int:
        raise ValueError("TDLib headless evidence version 2 required")
    if data.get("evidence_kind") != "headless_native_tdlib_probe" or data.get("mode") != mode:
        raise ValueError("Mismatched native sender/receiver or unsupported evidence kind")
    expected = {
        "test_dc": True,
        "auth_ready": True,
        "message_send_succeeded": mode == "send",
        "message_received": mode == "receive",
    }
    for field, flag in expected.items():
        if type(data.get(field)) is not bool or data[field] is not flag:
            raise ValueError("Missing actual test-DC authorization, delivery or reception flag")
    for key in ("tdlib_sha256", "account_fingerprint", "peer_fingerprint",
                "state_directory_fingerprint", "marker_sha256"):
        if not isinstance(data.get(key), str) or not SHA256.fullmatch(data[key]):
            raise ValueError("Invalid binary or redacted account/marker fingerprint")
    elapsed = data.get("elapsed_seconds")
    if type(elapsed) not in (int, float) or not math.isfinite(elapsed) or not 0 < elapsed <= 900:
        raise ValueError("Invalid or unbounded headless probe execution time")
    completed_text = data.get("completed_utc")
    if not isinstance(completed_text, str) or len(completed_text) > 48:
        raise ValueError("Missing UTC probe completion timestamp")
    try:
        completed = datetime.fromisoformat(completed_text)
    except ValueError as exc:
        raise ValueError("Invalid UTC timestamp") from exc
    if completed.utcoffset() != timedelta(0):
        raise ValueError("Probe completion must have explicit UTC timezone")
    if completed > now + timedelta(minutes=3) or now - completed > MAX_RECEIPT_AGE:
        raise ValueError("Stale or future-dated TDLib E2E probe")
    return completed


def verify_pair(sender: dict, receiver: dict, *,
                expected_tdlib_sha256: str, now: datetime | None = None) -> dict:
    now = now or datetime.now(timezone.utc)
    if now.utcoffset() != timedelta(0) or not SHA256.fullmatch(expected_tdlib_sha256):
        raise ValueError("Independent trusted TDLib SHA256 and UTC time required")
    sender_at = _validate_receipt(sender, "send", now)
    receiver_at = _validate_receipt(receiver, "receive", now)
    if abs(sender_at - receiver_at) > MAX_COMPLETION_GAP:
        raise ValueError("Sender/receiver probes are not a concurrent test")
    for receipt in (sender, receiver):
        if not hmac.compare_digest(receipt["tdlib_sha256"], expected_tdlib_sha256):
            raise ValueError("TDLib binary SHA256 differs from independently reviewed pin")
    if not hmac.compare_digest(sender["marker_sha256"], receiver["marker_sha256"]):
        raise ValueError("Sender and receiver did not use the same random delivery marker")
    if hmac.compare_digest(sender["account_fingerprint"], receiver["account_fingerprint"]):
        raise ValueError("Independent test accounts are required")
    if not (hmac.compare_digest(sender["account_fingerprint"], receiver["peer_fingerprint"])
            and hmac.compare_digest(receiver["account_fingerprint"], sender["peer_fingerprint"])):
        raise ValueError("Sender and receiver identities are not reciprocal")
    if hmac.compare_digest(sender["state_directory_fingerprint"],
                           receiver["state_directory_fingerprint"]):
        raise ValueError("Telegram account state directories must be independent")
    # These records can still be fabricated or copied. They are consistency
    # evidence only, NEVER signed physical-device QA or proof of real delivery.
    return {
        "schema_version": 1,
        "classification": "UNATTESTED_HEADLESS_TDLIB_RECEIPT_PAIR",
        "source_evidence_kind": "headless_native_tdlib_probe",
        "test_dc": True,
        "matched_marker_sha256": sender["marker_sha256"],
        "tdlib_sha256": expected_tdlib_sha256,
        "headless_receipt_pair_consistent": True,
        "real_network_delivery_independently_attested": False,
        "gui_e2e_verified": False,
        "physical_device_qa_verified": False,
        "production_release_approved": False,
        "sender_completed_utc": sender_at.isoformat(),
        "receiver_completed_utc": receiver_at.isoformat(),
    }


def _new_private_file(path: Path, record: dict) -> None:
    if not path.is_absolute() or path.is_symlink() or not path.parent.is_dir() or (
        path.parent != path.parent.resolve(strict=True)
    ):
        raise ValueError("Output must have a canonical absolute parent, without symlinks")
    content = json.dumps(record, sort_keys=True, indent=2) + "\n"
    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as out:
        out.write(content)
        out.flush()
        os.fsync(out.fileno())


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate independent TDLib sender/receiver evidence without credentials")
    parser.add_argument("--sender", type=Path, required=True)
    parser.add_argument("--receiver", type=Path, required=True)
    parser.add_argument("--expected-library-sha256", required=True)
    parser.add_argument("--out", type=Path, required=True)
    a = parser.parse_args()
    try:
        if a.sender == a.receiver:
            raise ValueError("Independent sender and receiver receipt files required")
        sender, sender_sha = read_receipt(a.sender)
        receiver, receiver_sha = read_receipt(a.receiver)
        result = verify_pair(sender, receiver,
                             expected_tdlib_sha256=a.expected_library_sha256.lower())
        result["sender_receipt_sha256"] = sender_sha
        result["receiver_receipt_sha256"] = receiver_sha
        _new_private_file(a.out, result)
        print("Two TDLib test-DC receipt files are consistent: unsigned/headless evidence only.")
        print("No Telegram credentials used; real GUI, independent network and physical QA not verified.")
        return 0
    except (ValueError, OSError, TypeError, KeyError, json.JSONDecodeError) as exc:
        # Never echo user-controlled raw payloads or filesystem contents.
        print("HEADLESS TDLib PAIR BLOCKED:", type(exc).__name__,
              "receipt validation failed", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
