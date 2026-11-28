"""Source-level native mobile entitlement and backup policy guards."""
import pathlib
import plistlib
import tempfile
import unittest
import xml.etree.ElementTree as ET

from importlib.util import module_from_spec, spec_from_file_location

module_path = pathlib.Path(__file__).resolve().parents[1] / "scripts" / "mobile_platform_audit.py"
spec = spec_from_file_location("mobile_platform_audit", module_path)
audit = module_from_spec(spec)
spec.loader.exec_module(audit)

NS = "http://schemas.android.com/apk/res/android"


class MobilePlatformAuditTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.base = pathlib.Path(self.directory.name)
        manifest = self.base / "android/app/src/main/AndroidManifest.xml"
        manifest.parent.mkdir(parents=True)
        manifest.write_text("""<manifest xmlns:android="http://schemas.android.com/apk/res/android">
<uses-permission android:name="android.permission.INTERNET"/>
<application android:allowBackup="false" android:fullBackupContent="false"
 android:usesCleartextTraffic="false" android:dataExtractionRules="@xml/data_extraction_rules"/>
</manifest>""")
        self.manifest = manifest
        rules = self.base / "android/app/src/main/res/xml/data_extraction_rules.xml"
        rules.parent.mkdir(parents=True)
        rules.write_text("""<data-extraction-rules>
<cloud-backup><exclude domain="root" path="."/></cloud-backup>
<device-transfer><exclude domain="root" path="."/></device-transfer>
</data-extraction-rules>""")
        self.ios = self.base / "ios/Runner"
        self.ios.mkdir(parents=True)
        with (self.ios / "Info.plist").open("wb") as stream:
            plistlib.dump({"CFBundleIdentifier": "eu.dyrakarmy.dgram"}, stream)
        (self.ios / "AppDelegate.swift").write_text(
            "dyrakdgram/security excludeFromBackup isExcludedFromBackup = true "
            "applicationSupportDirectory")

    def tearDown(self):
        self.directory.cleanup()

    def test_restrictive_generated_platforms_pass_source_audit(self):
        audit.check_android(self.base)
        audit.check_ios(self.base)

    def test_android_backup_enabled_is_rejected(self):
        self.manifest.write_text(
            self.manifest.read_text().replace('android:allowBackup="false"',
                                             'android:allowBackup="true"'))
        with self.assertRaisesRegex(ValueError, "allowBackup"):
            audit.check_android(self.base)

    def test_android_privileged_sms_permissions_are_rejected(self):
        self.manifest.write_text(
            self.manifest.read_text().replace("</manifest>",
            '<uses-permission android:name="android.permission.READ_SMS"/></manifest>'))
        with self.assertRaisesRegex(ValueError, "Forbidden"):
            audit.check_android(self.base)

    def test_ios_rejects_unreviewed_entitlements_and_filesharing(self):
        path = self.ios / "Info.plist"
        with path.open("wb") as out:
            plistlib.dump({"UIFileSharingEnabled": True}, out)
        with self.assertRaisesRegex(ValueError, "file sharing"):
            audit.check_ios(self.base)
        with path.open("wb") as out:
            plistlib.dump({}, out)
        entitlements = self.ios / "Runner.entitlements"
        with entitlements.open("wb") as out:
            plistlib.dump({"com.apple.developer.networking.networkextension": True}, out)
        with self.assertRaisesRegex(ValueError, "entitlements"):
            audit.check_ios(self.base)

    def test_ios_backup_channel_is_required(self):
        (self.ios / "AppDelegate.swift").write_text("unmodified runner")
        with self.assertRaisesRegex(ValueError, "storage protection"):
            audit.check_ios(self.base)


if __name__ == "__main__":
    unittest.main()
