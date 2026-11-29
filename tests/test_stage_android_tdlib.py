"""Hostile-input tests for official native Android TDLib binary staging.

The success test mocks the *real binary audit* and therefore verifies staging
logic only. It does not claim an actual TDLib library has passed ELF inspection.
"""
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import stage_android_tdlib as stage_lib


class NativeStagingTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.source = self.root / "official-jni"
        self.mobile = self.root / "mobile"
        self.android = self.mobile / "android/app/src/main"
        self.android.mkdir(parents=True)
        (self.android / "AndroidManifest.xml").write_text("<manifest/>")
        self.lockpath = ROOT / "mobile/native/tdlib.lock.json"
        self.lock = json.loads(self.lockpath.read_text())
        self.files = {}
        for abi in stage_lib.REQUIRED_ABIS:
            path = self.source / abi / "libtdjson.so"
            path.parent.mkdir(parents=True)
            # Synthetic files intentionally lack ELF magic: only allowlist
            # bookkeeping is tested; native audit is mocked at staging.
            path.write_bytes(("test-only-" + abi).encode())
            rel = f"{abi}/libtdjson.so"
            self.files[rel] = hashlib.sha256(path.read_bytes()).hexdigest()
        self.attestation = {
            "schema_version": 1,
            "source_revision": self.lock["source"]["revision"],
            "source_git_tree": self.lock["source"]["git_tree"],
            "native_sha256": dict(self.files),
        }
        self.attestation_path = self.root / "native-attestation.json"
        self.write_attestation()

    def write_attestation(self):
        self.attestation_path.write_text(json.dumps(self.attestation))

    def test_allowlist_uses_exact_source_and_abi_checksums(self):
        checked = stage_lib.verify_allowlist(self.source, self.attestation, self.lock)
        self.assertEqual({x["path"] for x in checked}, set(self.files))
        self.assertEqual(len(checked), 3)

    def test_wrong_hash_and_unreviewed_binary_are_rejected(self):
        self.attestation["native_sha256"]["arm64-v8a/libtdjson.so"] = "0" * 64
        with self.assertRaisesRegex(ValueError, "digest mismatch"):
            stage_lib.verify_allowlist(self.source, self.attestation, self.lock)
        self.attestation["native_sha256"] = dict(self.files)
        (self.source / "arm64-v8a/libmalicious.so").write_bytes(b"unexpected")
        with self.assertRaisesRegex(ValueError, "Missing pinned"):
            stage_lib.verify_allowlist(self.source, self.attestation, self.lock)

    def test_source_revision_or_tree_mismatch_is_rejected(self):
        self.attestation["source_git_tree"] = "a" * 40
        with self.assertRaisesRegex(ValueError, "revision/tree"):
            stage_lib.verify_allowlist(self.source, self.attestation, self.lock)

    def test_symlinked_inputs_are_refused(self):
        path = self.source / "x86_64/libtdjson.so"
        path.unlink()
        path.symlink_to(self.source / "arm64-v8a/libtdjson.so")
        with self.assertRaisesRegex(ValueError, "symlink"):
            stage_lib.verify_allowlist(self.source, self.attestation, self.lock)

    def test_missing_android_abi_is_rejected(self):
        (self.source / "armeabi-v7a/libtdjson.so").unlink()
        with self.assertRaisesRegex(ValueError, "Empty ABI"):
            stage_lib.verify_allowlist(self.source, self.attestation, self.lock)

    def test_real_binary_audit_is_mandatory_before_copy(self):
        self.write_attestation()
        with self.assertRaises(Exception):
            stage_lib.stage(self.source, self.mobile, self.attestation_path,
                            self.lockpath)
        self.assertFalse((self.android / "jniLibs").exists())

    def test_source_only_audit_can_stage_three_abis_but_never_approve_release(self):
        self.write_attestation()
        expected = [
            {"path": rel} for rel in self.files
        ]
        with patch.object(stage_lib, "audit_android", return_value=expected):
            result = stage_lib.stage(self.source, self.mobile,
                                     self.attestation_path, self.lockpath)
        self.assertFalse(result["production_release_approved"])
        self.assertFalse(result["physical_device_telegram_login_verified"])
        self.assertEqual(len(result["native_libraries"]), 3)
        for relative in self.files:
            self.assertEqual(
                stage_lib.file_sha256(self.android / "jniLibs" / relative),
                self.files[relative],
            )
        with patch.object(stage_lib, "audit_android", return_value=expected):
            with self.assertRaisesRegex(ValueError, "Refusing to replace"):
                stage_lib.stage(self.source, self.mobile,
                                self.attestation_path, self.lockpath)

    def test_production_gate_rejects_unresolved_openssl_and_dependency_pins(self):
        self.write_attestation()
        with self.assertRaisesRegex(ValueError, "PRODUCTION BLOCKED"):
            stage_lib.stage(self.source, self.mobile,
                            self.attestation_path, self.lockpath,
                            require_production_approval=True)


if __name__ == "__main__":
    unittest.main()
