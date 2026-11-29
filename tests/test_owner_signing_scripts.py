"""Owner-signing pathways are opt-in and must never smuggle credentials into CI."""
import pathlib
import subprocess
import unittest

ROOT=pathlib.Path(__file__).resolve().parents[1]

class OwnerSigningTests(unittest.TestCase):
    def test_all_real_signing_scripts_are_syntactically_valid(self):
        for name in ("sign_notarize_macos.sh","sign_ios_ipa.sh",
                     "sign_android_apk.sh","sign_linux_archive.sh"):
            script=ROOT/"scripts"/name
            self.assertTrue(script.is_file())
            result=subprocess.run(["bash","-n",str(script)],
                                  capture_output=True,text=True,check=False)
            self.assertEqual(result.returncode,0,name+": "+result.stderr)
            self.assertIn("set -euo pipefail",script.read_text())

    def test_owner_mac_notary_requires_real_accepted_ticket_and_linked_tdlib(self):
        s=(ROOT/"scripts/sign_notarize_macos.sh").read_text()
        for required in ("APPLE_DEVELOPER_IDENTITY", "APPLE_NOTARY_KEYCHAIN_PROFILE",
                         "verify_apple_tdlib.py", "codesign --force --timestamp",
                         "codesign --verify --deep --strict", "notarytool submit",
                         "--output-format json", 'receipt.get("status")!="Accepted"',
                         "stapler staple","stapler validate","spctl --assess",
                         "check_signed_native_desktop.py"):
            self.assertIn(required,s)
        self.assertNotIn("security import",s)
        self.assertNotIn("--apple-id",s)
        self.assertNotIn("--password",s)

    def test_signed_iphone_ipa_binds_existing_native_xcframework_and_real_team(self):
        s=(ROOT/"scripts/sign_ios_ipa.sh").read_text()
        for required in ("APPLE_EXPECTED_TEAM_ID","libtdjson.xcframework",
                         "flutter build ipa --release --export-options-plist",
                         "check_signed_native_mobile.py","--expected-apple-team-id",
                         "mobile_platform_audit.py"):
            self.assertIn(required,s)
        self.assertNotIn("flutter build ios --no-codesign",s)
        self.assertNotIn("security import",s)

    def test_android_keystore_passwords_come_only_from_environment(self):
        s=(ROOT/"scripts/sign_android_apk.sh").read_text()
        for required in ("ANDROID_RELEASE_KEYSTORE_PATH","ANDROID_RELEASE_KEY_ALIAS",
                         "ANDROID_EXPECTED_CERT_SHA256",
                         "env:ANDROID_KEYSTORE_PASSWORD","env:ANDROID_KEY_PASSWORD",
                         "zipalign -f","apksigner sign",
                         "check_signed_native_mobile.py"):
            self.assertIn(required,s)
        self.assertNotIn("--ks-pass pass:",s)
        self.assertNotIn("keytool -genkey",s)

    def test_linux_signer_uses_gpg_agent_and_independently_pinned_public_key(self):
        s=(ROOT/"scripts/sign_linux_archive.sh").read_text()
        for required in ("gpg --detach-sign --armor",
                         "check_signed_native_desktop.py",
                         "LINUX_TRUSTED_GPG_KEYRING_SHA256",
                         "LINUX_TRUSTED_GPG_KEYRING",
                         "--signer-fingerprint"):
            self.assertIn(required,s)
        for forbidden in ("--passphrase ","--pinentry-mode loopback",
                          "gpg --export-secret-keys"):
            self.assertNotIn(forbidden,s)

if __name__=="__main__":
    unittest.main()
