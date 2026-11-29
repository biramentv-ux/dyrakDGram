"""Platform-native publisher signatures must actually be validated, never fabricated."""
import hashlib
import importlib.util
from pathlib import Path
from unittest.mock import patch
import tempfile
import unittest

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location(
    "check_signed_native_desktop",ROOT/"scripts/check_signed_native_desktop.py")
assert spec and spec.loader
audit=importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


class SignedDesktopTests(unittest.TestCase):
    def test_unsigned_apple_app_or_missing_approved_team_rejected(self):
        with tempfile.TemporaryDirectory() as td:
            app=Path(td)/"dyrakDGram.app"
            app.mkdir()
            with self.assertRaisesRegex(ValueError,"macOS host"):
                audit.check_macos(app,"BAD")
            with patch.object(audit.sys,"platform","darwin"):
                with self.assertRaisesRegex(ValueError,"Missing"):
                    audit.check_macos(app,"ABCDEFGHIJ")

    def test_signed_mac_requires_verified_team_notarization_and_real_native_tdlib(self):
        with tempfile.TemporaryDirectory() as td:
            app=Path(td)/"dyrakDGram.app"
            info=app/"Contents/Info.plist"
            dylib=app/"Contents/Resources/resources/tdlib/libtdjson.dylib"
            info.parent.mkdir(parents=True)
            dylib.parent.mkdir(parents=True)
            info.write_text("info")
            dylib.write_bytes(b"fixture, NOT a real dylib")
            calls=[]
            def fake(args):
                calls.append(args)
                if args[:2]==["codesign","-dv"]:
                    return "Authority=Developer ID Application: Independent Tester\nTeamIdentifier=ABCDEFGHIJ\n"
                return ""
            with patch.object(audit.sys,"platform","darwin"),patch.object(audit,"invoke",fake):
                result=audit.check_macos(app,"ABCDEFGHIJ")
                self.assertEqual(result["team_id"],"ABCDEFGHIJ")
                self.assertIn("stapler validate",result["signature_tools"])
                self.assertTrue(any(c[0]=="spctl" for c in calls))
                self.assertTrue(any(c[:2]==["xcrun","stapler"] for c in calls))
            with patch.object(audit.sys,"platform","darwin"),patch.object(audit,"invoke",return_value="TeamIdentifier=WRONGTEAM"):
                with self.assertRaisesRegex(ValueError,"TeamIdentifier"):
                    audit.check_macos(app,"ABCDEFGHIJ")

    def test_linux_gpg_requires_trusted_fingerprint_keyring_and_actual_verification(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            pkg=root/"dyrak.tar.gz"
            sig=root/"dyrak.tar.gz.sig"
            key=root/"trusted.gpg"
            pkg.write_bytes(b"unsigned test archive only")
            sig.write_bytes(b"fake-signature")
            key.write_bytes(b"independently trusted public keyring fixture")
            key_hash=hashlib.sha256(key.read_bytes()).hexdigest()
            full_fp="A"*40
            with patch.object(audit,"invoke",return_value="[GNUPG:] VALIDSIG "+full_fp+" 2026-11-29"):
                report=audit.check_linux(pkg,sig,key,key_hash,full_fp)
                self.assertEqual(report["signer_fingerprint"],full_fp)
            with patch.object(audit,"invoke",return_value="[GNUPG:] VALIDSIG "+"B"*40):
                with self.assertRaisesRegex(ValueError,"fingerprint"):
                    audit.check_linux(pkg,sig,key,key_hash,full_fp)
            with self.assertRaisesRegex(ValueError,"keyring"):
                audit.check_linux(pkg,sig,key,"c"*64,full_fp)
            with patch.object(audit,"invoke",side_effect=ValueError("gpgv refused")):
                with self.assertRaisesRegex(ValueError,"gpgv refused"):
                    audit.check_linux(pkg,sig,key,key_hash,full_fp)

    def test_no_private_certificates_or_keys_are_imported_by_verifier(self):
        src=(ROOT/"scripts/check_signed_native_desktop.py").read_text()
        for forbidden in ("security import","codesign --sign","gpg --gen-key",
                          "openssl genpkey","certutil -importpfx"):
            self.assertNotIn(forbidden,src)
        self.assertIn("production_release_approved",src)
        self.assertIn("False",src)


if __name__=="__main__":
    unittest.main()
