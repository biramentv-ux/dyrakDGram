"""Verify Android/iOS generated platform security hardening."""
import importlib.util
import pathlib
import tempfile
import unittest
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location(
    "mobile_platform_config", ROOT / "scripts/mobile_platform_config.py")
assert spec and spec.loader
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


class MobilePlatformConfigTest(unittest.TestCase):
    def test_android_backup_disabled_and_internet_enabled(self):
        with tempfile.TemporaryDirectory() as directory:
            mobile = pathlib.Path(directory)
            path = mobile / "android/app/src/main/AndroidManifest.xml"
            path.parent.mkdir(parents=True)
            path.write_text(
                '<manifest xmlns:android="http://schemas.android.com/apk/res/android">'
                '<application android:label="dyrakDGram" /></manifest>', encoding="utf-8")
            mod.harden_android(mobile)
            mod.harden_android(mobile)
            root = ET.parse(path).getroot()
            app = root.find("application")
            self.assertEqual(app.get("{%s}allowBackup" % mod.ANDROID_NS), "false")
            self.assertEqual(app.get("{%s}dataExtractionRules" % mod.ANDROID_NS),
                             "@xml/data_extraction_rules")
            self.assertEqual(len(root.findall("uses-permission")), 1)
            self.assertTrue((mobile / "android/app/src/main/res/xml/"
                             "data_extraction_rules.xml").is_file())

    def test_ios_swift_channel_patched_idempotently(self):
        with tempfile.TemporaryDirectory() as directory:
            mobile = pathlib.Path(directory)
            path = mobile / "ios/Runner/AppDelegate.swift"
            path.parent.mkdir(parents=True)
            path.write_text(
                "import UIKit\nimport Flutter\n"
                "class AppDelegate: FlutterAppDelegate {\n"
                "func test() {\nGeneratedPluginRegistrant.register(with: self)\n}\n}\n",
                encoding="utf-8")
            mod.harden_ios(mobile)
            mod.harden_ios(mobile)
            self.assertEqual(path.read_text().count(mod.CHANNEL), 1)

    def test_ios_modern_uiscene_flutter_callback(self):
        with tempfile.TemporaryDirectory() as directory:
            mobile = pathlib.Path(directory)
            path = mobile / "ios/Runner/AppDelegate.swift"
            path.parent.mkdir(parents=True)
            path.write_text(
                "import Flutter\\nclass AppDelegate: FlutterImplicitEngineDelegate {\\n"
                "func didInitializeImplicitFlutterEngine("
                "_ engineBridge: FlutterImplicitEngineBridge) {\\n"
                "GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)\\n"
                "}\\n}\\n", encoding="utf-8")
            mod.harden_ios(mobile)
            content = path.read_text(encoding="utf-8")
            self.assertIn("engineBridge.pluginRegistry.registrar(", content)
            self.assertIn("registrar.messenger()", content)
            self.assertNotIn("window?.rootViewController", content)
            mod.harden_ios(mobile)
            self.assertEqual(path.read_text().count(mod.CHANNEL), 1)

    def test_ios_fails_closed_when_template_changes(self):
        with tempfile.TemporaryDirectory() as directory:
            mobile = pathlib.Path(directory)
            path = mobile / "ios/Runner/AppDelegate.swift"
            path.parent.mkdir(parents=True)
            path.write_text("no standard plugin registrant", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "Unexpected iOS"):
                mod.harden_ios(mobile)


if __name__ == "__main__":
    unittest.main()
