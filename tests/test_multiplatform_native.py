"""Fail-closed developer CI contract across Windows/macOS/Linux/Android/iOS/Web."""
from __future__ import annotations

import json
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]


def read(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf8")


class NativeClientMatrixTests(unittest.TestCase):
    def test_all_six_clients_present_and_production_claims_disabled(self):
        matrix = json.loads(read("shared/native_client_matrix.json"))
        self.assertFalse(matrix["production_release_approved"])
        self.assertFalse(matrix["physical_device_telegram_login_verified"])
        targets = matrix["targets"]
        self.assertEqual({x["id"] for x in targets},
                         {"windows", "macos", "linux", "android", "ios", "web"})
        for item in targets:
            self.assertFalse(item["production_ready"])
            for workflow in item["workflows"]:
                self.assertTrue((ROOT / workflow).is_file(), workflow)
            if item["id"] == "web":
                self.assertIsNone(item["proven_native_binary_required"])
                self.assertIn("TDWeb/WebAssembly", item["engine"])
            else:
                self.assertEqual(item["engine"], "official native TDLib JSON C API")
                self.assertTrue(item["proven_native_binary_required"])

    def test_locked_external_sources_are_full_commit_and_tree_hashes(self):
        deps = json.loads(read("mobile/native/multiplatform-build.lock.json"))
        self.assertFalse(deps["production_release_approved"])
        self.assertFalse(deps["third_party_dependency_security_audit_approved"])
        for section in (deps["openssl_android"], deps["vcpkg_windows"]):
            for key in ("commit", "git_tree"):
                self.assertRegex(section[key], r"^[a-f0-9]{40}$")
        self.assertEqual(deps["openssl_android"]["version"], "3.5.5")
        self.assertEqual(deps["openssl_android"]["android_api"], 24)
        self.assertEqual(set(deps["openssl_android"]["configure"]),
                         {"arm64-v8a","armeabi-v7a","x86_64"})
        self.assertEqual(deps["vcpkg_windows"]["triplet"],"x64-windows-static")

    def test_real_native_sources_and_symbol_verification_not_downloaded_dll(self):
        android = read("scripts/build_official_tdlib_android.sh")
        windows = read("scripts/build_official_tdlib_windows.ps1")
        linux = read("scripts/build_official_tdlib_linux.sh")
        apple = read("scripts/build_official_tdlib_apple.sh")
        for script in (android,windows,linux,apple):
            self.assertIn("HEAD^{tree}", script)
            self.assertIn("tdlib.lock.json", script)
            self.assertIn("td_send", script if script != apple else read("scripts/verify_apple_tdlib.py"))
        for required in ("openssl-src", "android.toolchain.cmake","arm64-v8a",
                         "armeabi-v7a","x86_64","readelf -h","getAuthorizationState"):
            # Authentication itself is tested by the emulator Flutter file.
            corpus = android + read("mobile/integration_test/android_native_tdlib_test.dart") + read("mobile/lib/td_transport.dart")
            self.assertIn(required, corpus)
        for required in ("x64-windows-static","dumpbin /exports","tdlib_native_smoke.py",
                         "tdjson.dll","vcpkg.exe"):
            self.assertIn(required, windows)
        self.assertNotIn("Start-BitsTransfer",windows)
        self.assertNotIn("Invoke-WebRequest",windows)

    def test_android_windows_jobs_generate_true_artifacts_and_emulator_ffi(self):
        flow = read(".github/workflows/native-tdlib-windows-android.yml")
        for required in ("pull_request:", "push:", "workflow_dispatch:",
                         "build_official_tdlib_windows.ps1",
                         "build_official_tdlib_android.sh",
                         "arm64-v8a, armeabi-v7a, x86_64",
                         "Package-Windows.ps1",
                         "flutter build apk --debug",
                         "integration_test/android_native_tdlib_test.dart",
                         "reactivecircus/android-emulator-runner@v2",
                         "test -c /dev/kvm", "disable-linux-hw-accel: false",
                         "stage_android_tdlib.py",
                         "mobile_tdlib_audit.py",
                         "SHA256SUMS", "upload-artifact@v4"):
            self.assertIn(required,flow)
        for forbidden in ("gh release create", "flutter build appbundle --release",
                          "secrets.APPLE_CERTIFICATE", "secrets.ANDROID_KEYSTORE"):
            self.assertNotIn(forbidden,flow)

    def test_every_exact_main_sha_triggers_all_native_platform_builds(self):
        workflows = (
            ".github/workflows/native-tdlib-windows-android.yml",
            ".github/workflows/native-tdlib-linux.yml",
            ".github/workflows/native-tdlib-apple.yml",
        )
        for path in workflows:
            flow = read(path)
            self.assertIn("  push:\n    branches: [main]\n", flow, path)
            push = flow.split("  push:\n", 1)[1].split("  pull_request:\n", 1)[0] \
                if flow.index("  push:\n") < flow.index("  pull_request:\n") \
                else flow.split("  push:\n", 1)[1].split("\npermissions:", 1)[0]
            self.assertNotIn("    paths:", push,
                "Filtered native CI cannot satisfy exact-SHA release evidence: " + path)
            self.assertIn("  pull_request:\n", flow)
        gate = read("scripts/release_gate.mjs")
        self.assertIn("verifyProductionCiRuns", gate)
        self.assertIn("Production native/security CI not green", gate)

    def test_browser_wasm_stays_standalone_from_native_dll(self):
        browser = read(".github/workflows/browser.yml")
        runtime = read("web/app/browser_runtime.js")
        self.assertIn("scripts/build_browser.mjs", browser)
        self.assertIn("TdClient", runtime)
        self.assertNotIn("DynamicLibrary.open",runtime)
        self.assertNotIn("tdjson.dll",runtime)

    def test_existing_other_native_client_ci_remains_enforced(self):
        self.assertIn("native ABI", read(".github/workflows/native-tdlib-linux.yml"))
        self.assertIn("getAuthorizationState", read("scripts/tdlib_native_smoke.py"))
        self.assertIn("xcframework", read(".github/workflows/native-tdlib-apple.yml"))
        self.assertIn("integration_test/apple_native_tdlib_test.dart",
                      read(".github/workflows/native-tdlib-apple.yml"))


if __name__ == "__main__":
    unittest.main()
