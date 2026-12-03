"""Negative-path structural tests for actual OS-signed native mobile release admission.

Mocking subprocess in one test is solely to test the plumbing, NOT evidence
that a real APK/IPA has passed cryptographic verification.
"""
import importlib
import json
import plistlib
from pathlib import Path
import struct
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
checker = importlib.import_module("check_signed_native_mobile")


class SignedMobileCandidateTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.apk = self.root / "release.apk"
        self.ipa = self.root / "release.ipa"
        self.commit = "c" * 40
        self.cert = "a" * 64
        self.team = "A1B2C3D4E5"

    @staticmethod
    def make_zip(path, entries):
        with zipfile.ZipFile(path, "w") as archive:
            for name, payload in entries.items():
                archive.writestr(name, payload)

    def test_debug_apk_without_tdlib_fails_even_with_certificate(self):
        self.make_zip(self.apk, {"lib/arm64-v8a/libflutter.so": b"placeholder"})
        with self.assertRaisesRegex(ValueError, "missing official native TDLib"):
            checker.inspect(self.apk, "android", self.commit,
                            certificate=self.cert)

    def test_unsigned_ios_app_zip_is_not_a_signed_ipa(self):
        self.make_zip(self.ipa, {"Runner.app/Runner": b"fake"})
        with self.assertRaisesRegex(ValueError, "not a signed device IPA"):
            checker.inspect(self.ipa, "ios", self.commit,
                            team_id=self.team)

    def test_missing_real_publisher_pin_fails_before_signature_checks(self):
        self.make_zip(self.apk, {"metadata": b"test"})
        self.make_zip(self.ipa, {"Runner.app/Runner": b"unsigned-test-only"})
        with self.assertRaisesRegex(ValueError, "Trusted Android signing certificate"):
            checker.inspect(self.apk, "android", self.commit)
        with self.assertRaisesRegex(ValueError, "Trusted Apple Developer Team"):
            checker.inspect(self.ipa, "ios", self.commit)

    def test_commit_id_and_payload_paths_cannot_be_unpinned(self):
        self.make_zip(self.apk, {"metadata": b"test"})
        with self.assertRaisesRegex(ValueError, "40-hex"):
            checker.inspect(self.apk, "android", "main", certificate=self.cert)
        with self.assertRaisesRegex(ValueError, "symlinked"):
            linked = self.root / "signed.apk"
            linked.symlink_to(self.apk)
            checker.inspect(linked, "android", self.commit,
                            certificate=self.cert)

    def test_archive_path_traversal_and_zip_duplicate_are_rejected(self):
        self.make_zip(self.apk, {"../secret": b"secret"})
        with zipfile.ZipFile(self.apk) as archive:
            with self.assertRaisesRegex(ValueError, "Unsafe"):
                checker.check_zip_paths(archive)
        with zipfile.ZipFile(self.apk, "w") as archive:
            archive.writestr("x", b"x")
            archive.writestr("x", b"y")
        with zipfile.ZipFile(self.apk) as archive:
            with self.assertRaisesRegex(ValueError, "Duplicate"):
                checker.check_zip_paths(archive)

    def test_android_abi_audit_and_trusted_certificate_plumbing(self):
        entries = {}
        for abi, machine in checker.ELF_MACHINES.items():
            entries[f"lib/{abi}/libtdjson.so"] = (
                b"\x7fELF\x02\x01" + b"\x00" * 12 +
                struct.pack("<H", machine) + b"\x00" * 8)
        self.make_zip(self.apk, entries)
        metadata = [
            {"path": f"{abi}/libtdjson.so", "sha256": "f" * 64}
            for abi in checker.ABIS
        ]
        from subprocess import CompletedProcess
        result = CompletedProcess(
            ["apksigner"], 0,
            stdout="Signer #1 certificate SHA-256 digest: " + self.cert,
            stderr="",
        )
        with patch.object(checker, "audit_android", return_value=metadata), \
             patch.object(checker, "execute", return_value=result) as runner:
            report = checker.inspect(self.apk, "android", self.commit,
                                     certificate=self.cert)
        self.assertTrue(report["signature_verified"])
        self.assertFalse(report["physical_device_qa_verified"])
        self.assertFalse(report["production_release_approved"])
        self.assertEqual(report["inspection"]["platform"], "android")
        runner.assert_called_once()

    def test_ios_signed_dynamic_tdlib_is_verified_in_framework_not_runner(self):
        magic = b"\xcf\xfa\xed\xfe" + b"not-a-real-binary-test"
        self.make_zip(self.ipa, {
            "Payload/Runner.app/Runner": magic,
            "Payload/Runner.app/embedded.mobileprovision": b"fixture",
            "Payload/Runner.app/Frameworks/libtdjson.framework/libtdjson": magic,
            "Payload/Runner.app/Frameworks/libtdjson.framework/Info.plist": plistlib.dumps({
                "CFBundlePackageType": "FMWK", "CFBundleExecutable": "libtdjson",
            }),
        })
        from subprocess import CompletedProcess
        required = " ".join("0000 T _" + name + "\n" for name in
                            sorted(checker.REQUIRED))

        def fake_execute(cmd):
            if cmd[0] == "lipo":
                return CompletedProcess(cmd, 0, stdout="arm64\n", stderr="")
            if cmd[0] == "nm":
                self.assertIn("libtdjson.framework/libtdjson", cmd[-1])
                return CompletedProcess(cmd, 0, stdout=required, stderr="")
            if cmd[:2] == ["codesign", "-dv"]:
                return CompletedProcess(cmd, 0,
                    stdout="TeamIdentifier=" + self.team + "\n", stderr="")
            return CompletedProcess(cmd, 0, stdout="", stderr="")

        with patch.object(checker, "execute", side_effect=fake_execute):
            report = checker.inspect(self.ipa, "ios", self.commit,
                                     team_id=self.team)
        self.assertTrue(report["signature_verified"])
        self.assertEqual(report["inspection"]["native_architectures"], ["arm64"])
        self.assertEqual(set(report["inspection"]["native_symbols"]), checker.REQUIRED)
        self.assertEqual(len(report["inspection"]["native_library_sha256"]), 64)
        self.assertFalse(report["production_release_approved"])

        with patch.object(checker, "execute", side_effect=ValueError("dylib signature invalid")):
            with self.assertRaisesRegex(ValueError, "dylib signature invalid"):
                checker.inspect(self.ipa, "ios", self.commit, team_id=self.team)

    def test_ios_ipa_without_official_linked_native_tdlib_is_rejected(self):
        self.make_zip(self.ipa, {
            "Payload/Runner.app/Runner": b"\\xcf\\xfa\\xed\\xfe",
            "Payload/Runner.app/embedded.mobileprovision": b"fixture",
        })
        with self.assertRaisesRegex(ValueError, "not a signed device IPA"):
            checker.inspect(self.ipa, "ios", self.commit, team_id=self.team)

    def test_cert_mismatch_rejected(self):
        entries = {
            f"lib/{abi}/libtdjson.so": b"\x7fELF\x02\x01" + b"\0" * 18
            for abi in checker.ABIS
        }
        self.make_zip(self.apk, entries)
        from subprocess import CompletedProcess
        result = CompletedProcess(["apksigner"], 0, stdout=(
            "Signer #1 certificate SHA-256 digest: " + "f" * 64), stderr="")
        with patch.object(checker, "audit_android", return_value=[
            {"path": f"{abi}/libtdjson.so", "sha256": "a" * 64}
            for abi in checker.ABIS
        ]), patch.object(checker, "execute", return_value=result):
            with self.assertRaisesRegex(ValueError, "does not match"):
                checker.inspect(self.apk, "android", self.commit,
                                certificate=self.cert)


if __name__ == "__main__":
    unittest.main()
