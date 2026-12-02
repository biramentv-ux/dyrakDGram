"""Source-only safety and staging tests for official TDLib Apple build integration."""
from __future__ import annotations

import hashlib
import importlib.util
import json
import plistlib
from pathlib import Path
import shutil
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


def script_module(name: str):
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / (name + ".py"))
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


audit = script_module("verify_apple_tdlib")
stager = script_module("stage_apple_tdlib_flutter")


class AppleNativeSafetyTests(unittest.TestCase):
    def test_exports_are_both_modern_ios_and_legacy_desktop(self):
        symbols = "\n".join("00000000000abcd0 T _" + symbol for symbol in audit.EXPORTS)
        audit.check_symbols(symbols)
        with self.assertRaisesRegex(ValueError, "td_receive"):
            audit.check_symbols(symbols.replace("_td_receive", "_missing_receive"))

    def test_unbundled_openssl_or_local_macos_dylibs_refused(self):
        for allowed in (
            "libtdjson.dylib:\n\t@rpath/libtdjson.dylib (compatibility version 1.0.0)\n"
            "\t/usr/lib/libz.1.dylib (compatibility version 1.0.0)\n",
            "libtdjson.dylib:\n\t/System/Library/Frameworks/Security.framework/Versions/A/Security (compatibility version 1.0.0)\n",
        ):
            audit.check_dependencies(allowed)
        for invalid in ("/opt/homebrew/opt/openssl@3/lib/libcrypto.3.dylib",
                        "/usr/local/opt/openssl@3/lib/libcrypto.3.dylib",
                        "/private/tmp/native/libtdjson.dylib"):
            with self.assertRaisesRegex(ValueError, "Unbundled"):
                audit.check_dependencies("libtdjson.dylib:\n\t"+invalid+" (compatibility version 1.0.0)\n")

    def test_universal_ios_otool_headers_are_not_false_dependencies(self):
        # Real Xcode otool -L output repeats the absolute inspected filename
        # for each ARM64 / x86_64 slice. It is NOT a linked third-party dylib.
        valid = (
            "/Users/runner/ios-simulator/libtdjson.dylib (architecture arm64):\n"
            "\t@rpath/libtdjson.dylib (compatibility version 1.0.0)\n"
            "\t/usr/lib/libc++.1.dylib (compatibility version 1.0.0)\n"
            "/Users/runner/ios-simulator/libtdjson.dylib (architecture x86_64):\n"
            "\t@rpath/libtdjson.dylib (compatibility version 1.0.0)\n"
            "\t/System/Library/Frameworks/Security.framework/Versions/A/Security "
            "(compatibility version 1.0.0)\n"
        )
        audit.check_dependencies(valid)
        unsafe = valid.replace(
            "\t/System/Library/Frameworks/Security.framework/Versions/A/Security ",
            "\t/opt/homebrew/lib/libcrypto.3.dylib "
        )
        with self.assertRaisesRegex(ValueError, "Unbundled"):
            audit.check_dependencies(unsafe)
        with self.assertRaisesRegex(ValueError, "missing Mach-O"):
            audit.check_dependencies("@rpath/libtdjson.dylib (compatibility version 1.0.0)\n")

    def fixture(self, root: Path):
        source = root / "source"
        variants = []
        for folder, identifier in (("ios-device", "ios-arm64"),
                                   ("ios-simulator", "ios-arm64_x86_64-simulator")):
            bundle = Path("libtdjson.framework/libtdjson")
            original = source / folder / bundle
            original.parent.mkdir(parents=True)
            original.write_bytes(f"synthetic {folder} fixture".encode())
            payload = source / "libtdjson.xcframework" / identifier / bundle
            payload.parent.mkdir(parents=True)
            shutil.copyfile(original, payload)
            variant = {"LibraryIdentifier": identifier, "LibraryPath": "libtdjson.framework",
                       "SupportedPlatform": "ios"}
            if folder == "ios-simulator":
                variant["SupportedPlatformVariant"] = "simulator"
            variants.append(variant)
        with (source / "libtdjson.xcframework/Info.plist").open("wb") as file:
            plistlib.dump({"AvailableLibraries": variants}, file)
        lock = json.loads((ROOT / "mobile/native/tdlib.lock.json").read_text())
        (root / "mobile/native").mkdir(parents=True)
        (root / "mobile/native/tdlib.lock.json").write_text(json.dumps(lock))
        (root / "mobile/pubspec.yaml").write_text("name: test\n\ndependencies:\n  flutter:\n    sdk: flutter\n")
        (root / "apple/tdlib_flutter_plugin").mkdir(parents=True)
        manifest = {
            "build_profile": "ios", "source": lock["source"],
            "official_source_verified": True, "native_abi_checked": True,
            "production_release_approved": False, "apple_signed": False,
            "libraries": [
                {"platform": p, "sha256": hashlib.sha256(
                    (source / p / "libtdjson.framework/libtdjson").read_bytes()).hexdigest()}
                for p in ("ios-device", "ios-simulator")
            ]
        }
        (source / "TDLIB_APPLE_PROVENANCE.json").write_text(json.dumps(manifest))
        return source, root / "mobile", root / "apple/tdlib_flutter_plugin"

    def test_staging_requires_exact_both_hashes_and_is_opt_in(self):
        with tempfile.TemporaryDirectory() as temp:
            source, mobile, plugin = self.fixture(Path(temp))
            stager.stage(source, mobile, plugin)
            self.assertTrue((plugin / "ios/Frameworks/libtdjson.xcframework/Info.plist").is_file())
            self.assertIn("dyrak_tdlib_native", (mobile / "pubspec.yaml").read_text())
            with self.assertRaisesRegex(ValueError, "overwrite"):
                stager.stage(source, mobile, plugin)
        with tempfile.TemporaryDirectory() as temp:
            source, mobile, plugin = self.fixture(Path(temp))
            packaged = (source / "libtdjson.xcframework/ios-arm64"
                        / "libtdjson.framework/libtdjson")
            packaged.write_bytes(b"wrong embedded binary")
            with self.assertRaisesRegex(ValueError, "hash mismatch"):
                stager.stage(source, mobile, plugin)

    def test_android_native_gate_requires_hardware_and_real_ffi(self):
        workflow = (ROOT / ".github/workflows/native-tdlib-windows-android.yml").read_text()
        self.assertIn("test -c /dev/kvm", workflow)
        self.assertIn("disable-linux-hw-accel: false", workflow)
        self.assertIn("integration_test/android_native_tdlib_test.dart", workflow)

    def test_framework_install_name_and_otool_header(self):
        audit.check_dependencies(
            "libtdjson.framework/libtdjson (architecture arm64):\n"
            "\t@rpath/libtdjson.framework/libtdjson (compatibility version 1.0.0)\n"
            "\t/usr/lib/libz.1.dylib (compatibility version 1.0.0)\n"
        )

    def test_build_script_pins_official_git_tree_and_denies_ship_claims(self):
        script = (ROOT / "scripts/build_official_tdlib_apple.sh").read_text()
        self.assertIn("mobile/native/tdlib.lock.json", script)
        self.assertIn("HEAD^{tree}", script)
        self.assertIn("git -C", script)
        self.assertIn("make OpenSSL-iOS OpenSSL-iOS-simulator", script)
        self.assertIn("xcodebuild -create-xcframework", script)
        self.assertIn('-framework "$OUTPUT/ios-device/libtdjson.framework"', script)
        self.assertNotIn('-library "$OUTPUT/ios-device/', script)
        self.assertIn("tdlib_native_smoke.py", script)
        self.assertNotIn("readarray ", script)  # Apple's system Bash is 3.2
        self.assertNotIn("security import", script)

    def test_apple_native_workflow_has_real_ffi_sim_and_macos_app_checks(self):
        workflow = (ROOT / ".github/workflows/native-tdlib-apple.yml").read_text()
        for contract in ("macos-latest", "build_official_tdlib_apple.sh",
                         "stage_apple_tdlib_flutter.py", "flutter build ios --simulator",
                         "integration_test/apple_native_tdlib_test.dart",
                         "simctl boot", "cargo tauri build --bundles app",
                         "tdlib_native_smoke.py", "actions/upload-artifact@v4",
                         "SHA256SUMS", "NOT-SIGNED", "NO-REAL-ACCOUNT",
                         "xcodebuild -workspace", "-archivePath",
                         "CODE_SIGNING_ALLOWED=NO", ".xcarchive.zip"):
            self.assertIn(contract, workflow)
        for dangerous in ("APPLE_CERTIFICATE", "APPLE_ID_PASSWORD",
                          "gh release create", "flutter build ipa",
                          "security import", "provisioning-profile"):
            self.assertNotIn(dangerous, workflow)


if __name__ == "__main__":
    unittest.main()
