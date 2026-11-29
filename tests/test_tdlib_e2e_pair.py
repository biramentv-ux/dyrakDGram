"""Only deterministic simulated receipts. No Telegram account, device or E2E claim."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]


def module(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / (name + ".py"))
    assert spec and spec.loader
    obj = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(obj)
    return obj


pair = module("tdlib_e2e_pair")
TDLIB_HASH = "a" * 64
MARKER = "DGTEST-0123456789abcdef0123456789abcdef"
NOW = datetime(2026, 11, 29, 15, 0, tzinfo=timezone.utc)


def fingerprint(kind: str, value: str) -> str:
    return hmac.new(MARKER.encode(), (kind + ":" + value).encode(),
                    hashlib.sha256).hexdigest()


def fixture():
    base = {
        "evidence_schema_version": 2,
        "evidence_kind": "headless_native_tdlib_probe",
        "test_dc": True,
        "tdlib_sha256": TDLIB_HASH,
        "auth_ready": True,
        "marker_sha256": hashlib.sha256(MARKER.encode()).hexdigest(),
        "completed_utc": NOW.isoformat(),
        "elapsed_seconds": 12.75,
    }
    sender = {
        **base,
        "mode": "send",
        "message_send_succeeded": True,
        "message_received": False,
        "account_fingerprint": fingerprint("account", "123"),
        "peer_fingerprint": fingerprint("account", "456"),
        "state_directory_fingerprint": fingerprint("state", "/tmp/controlled-sender"),
    }
    receiver = {
        **base,
        "mode": "receive",
        "message_send_succeeded": False,
        "message_received": True,
        "account_fingerprint": fingerprint("account", "456"),
        "peer_fingerprint": fingerprint("account", "123"),
        "state_directory_fingerprint": fingerprint("state", "/tmp/controlled-receiver"),
    }
    return sender, receiver


class TwoAccountPairTests(unittest.TestCase):
    def verify(self, sender, receiver):
        return pair.verify_pair(sender, receiver, expected_tdlib_sha256=TDLIB_HASH, now=NOW)

    def test_matching_fixtures_only_prove_receipt_consistency(self):
        sender, receiver = fixture()
        report = self.verify(sender, receiver)
        self.assertTrue(report["headless_receipt_pair_consistent"])
        self.assertFalse(report["real_network_delivery_independently_attested"])
        self.assertFalse(report["gui_e2e_verified"])
        self.assertFalse(report["physical_device_qa_verified"])
        self.assertFalse(report["production_release_approved"])
        self.assertNotIn("phone", json.dumps(report))
        self.assertNotIn("account_fingerprint", json.dumps(report))

    def test_exact_delivery_flags_are_not_optional_or_truthy(self):
        for field, value, mode in (
            ("test_dc", False, "send"), ("auth_ready", "yes", "send"),
            ("message_send_succeeded", 1, "send"),
            ("message_send_succeeded", True, "receive"),
            ("message_received", True, "send"),
            ("message_received", False, "receive"),
        ):
            sender, receiver = fixture()
            item = sender if mode == "send" else receiver
            item[field] = value
            with self.subTest(field=field, mode=mode, value=value):
                with self.assertRaisesRegex(ValueError, "Missing actual test-DC"):
                    self.verify(sender, receiver)

    def test_cross_account_identity_and_state_isolation(self):
        mutations = [
            ("receiver", "peer_fingerprint", fingerprint("account", "different"), "reciprocal"),
            ("sender", "account_fingerprint", fingerprint("account", "456"), "Independent test accounts"),
            ("receiver", "state_directory_fingerprint",
             fingerprint("state", "/tmp/controlled-sender"), "independent"),
            ("receiver", "marker_sha256", "f" * 64, "same random"),
            ("receiver", "tdlib_sha256", "c" * 64, "reviewed pin"),
            ("sender", "mode", "identify", "Mismatched native"),
            ("sender", "evidence_kind", "mocked_gui", "Mismatched native"),
            ("receiver", "evidence_schema_version", 1, "version 2"),
        ]
        for who, key, value, expected in mutations:
            sender, receiver = fixture()
            (sender if who == "sender" else receiver)[key] = value
            with self.subTest(who=who, field=key):
                with self.assertRaisesRegex(ValueError, expected):
                    self.verify(sender, receiver)

    def test_reject_stale_future_nonutc_unbounded_and_nonsimultaneous_probes(self):
        cases = [
            ("sender", "completed_utc", (NOW-timedelta(hours=25)).isoformat(), "Stale"),
            ("sender", "completed_utc", (NOW+timedelta(minutes=4)).isoformat(), "Stale"),
            ("sender", "completed_utc", NOW.replace(tzinfo=None).isoformat(), "explicit UTC"),
            ("sender", "completed_utc", "not-a-date", "Invalid UTC"),
            ("sender", "elapsed_seconds", 0, "unbounded"),
            ("sender", "elapsed_seconds", float("nan"), "unbounded"),
            ("sender", "elapsed_seconds", 901, "unbounded"),
            ("sender", "elapsed_seconds", True, "unbounded"),
            ("receiver", "completed_utc", (NOW-timedelta(minutes=20)).isoformat(),
             "concurrent"),
        ]
        for who, key, value, expected in cases:
            sender, receiver = fixture()
            (sender if who == "sender" else receiver)[key] = value
            with self.subTest(who=who, field=key, value=value):
                with self.assertRaisesRegex(ValueError, expected):
                    self.verify(sender, receiver)

    def test_require_independently_supplied_full_tdlib_sha256(self):
        sender, receiver = fixture()
        with self.assertRaisesRegex(ValueError, "Independent trusted"):
            pair.verify_pair(sender, receiver, expected_tdlib_sha256="bad", now=NOW)
        with self.assertRaisesRegex(ValueError, "reviewed pin"):
            pair.verify_pair(sender, receiver, expected_tdlib_sha256="b"*64, now=NOW)

    def test_strict_json_reader_rejects_extra_fields_duplicates_symlinks_and_permissions(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td).resolve()
            path = root / "sender.json"
            data = fixture()[0]
            path.write_text(json.dumps(data), encoding="utf8")
            os.chmod(path, 0o600)
            loaded, sha = pair.read_receipt(path)
            self.assertEqual(loaded, data)
            self.assertEqual(sha, hashlib.sha256(path.read_bytes()).hexdigest())
            data["phone_number"] = "+359..."
            path.write_text(json.dumps(data), encoding="utf8")
            with self.assertRaisesRegex(ValueError, "Unexpected fields"):
                pair.read_receipt(path)
            path.write_text('{"mode":"send","mode":"receive"}', encoding="utf8")
            with self.assertRaisesRegex(ValueError, "Duplicate JSON fields"):
                pair.read_receipt(path)
            if os.name != "nt":
                link = root / "symlink.json"
                link.symlink_to(path)
                with self.assertRaisesRegex(ValueError, "canonical absolute"):
                    pair.read_receipt(link)
                os.chmod(path, 0o644)
                with self.assertRaisesRegex(ValueError, "owner-only"):
                    pair.read_receipt(path)

    def test_private_new_output_never_overwrites_forged_evidence(self):
        with tempfile.TemporaryDirectory() as td:
            out = Path(td).resolve() / "verified-pair.json"
            sender, receiver = fixture()
            report = self.verify(sender, receiver)
            pair._new_private_file(out, report)
            parsed = json.loads(out.read_text())
            self.assertFalse(parsed["production_release_approved"])
            if os.name != "nt":
                self.assertEqual(out.stat().st_mode & 0o777, 0o600)
            with self.assertRaises(FileExistsError):
                pair._new_private_file(out, report)
            if os.name != "nt":
                link = out.parent / "link.json"
                link.symlink_to(out)
                with self.assertRaises((ValueError, FileExistsError)):
                    pair._new_private_file(link, report)

    def test_real_probe_writes_nonreversible_pairable_ids_only_after_actual_send_receive(self):
        text = (ROOT / "scripts/tdlib_e2e.py").read_text()
        for expected in (
            'if args.mode in ("send", "receive")',
            '"evidence_schema_version": 2',
            '"evidence_kind": "headless_native_tdlib_probe"',
            '"account_fingerprint"',
            '"peer_fingerprint"',
            '"state_directory_fingerprint"',
            'hmac.new(args.marker.encode("utf-8")',
            '"marker_sha256"',
        ):
            self.assertIn(expected, text)
        self.assertNotIn('"phone_number":', text.split("result.update({", 1)[-1])

    def test_does_not_autoapprove_device_or_release_evidence(self):
        src = (ROOT / "scripts/tdlib_e2e_pair.py").read_text()
        self.assertNotIn('qa/evidence/device_receipts.json', src)
        self.assertNotIn('qa/evidence/release_artifacts.json', src)
        self.assertIn('"physical_device_qa_verified": False', src)
        self.assertIn('"production_release_approved": False', src)


if __name__ == "__main__":
    unittest.main()
