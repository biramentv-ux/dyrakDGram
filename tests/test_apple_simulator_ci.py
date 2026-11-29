"""Offline simulator selection and Apple CI workflow safety tests."""
import importlib.util
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location(
    "apple_simulator_ci", ROOT / "scripts/apple_simulator_ci.py"
)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class SimulatorSelectionTests(unittest.TestCase):
    def setUp(self):
        self.runtimes = [
            {"identifier": "com.apple.CoreSimulator.SimRuntime.iOS-18-6", "version": "18.6", "isAvailable": True},
            {"identifier": "com.apple.CoreSimulator.SimRuntime.iOS-26-5", "version": "26.5", "isAvailable": True},
            {"identifier": "com.apple.CoreSimulator.SimRuntime.iOS-27-0", "version": "27.0", "isAvailable": False},
            {"identifier": "com.apple.CoreSimulator.SimRuntime.watchOS-26-0", "version": "26.0", "isAvailable": True},
        ]
        self.devices = [
            {"name": "Apple Watch Ultra", "identifier": "watch"},
            {"name": "iPhone 16 Pro", "identifier": "iphone16"},
            {"name": "iPhone 17 Pro", "identifier": "iphone17"},
            {"name": "iPad Pro", "identifier": "ipad"},
        ]

    def test_selects_latest_available_iphone_not_unavailable_or_watch(self):
        candidates = module.simulator_candidates(self.runtimes, self.devices)
        self.assertEqual(candidates[0],
                         ("com.apple.CoreSimulator.SimRuntime.iOS-26-5", "iphone17", "iPhone 17 Pro"))
        self.assertEqual(len(candidates), 4)
        self.assertNotIn("iOS-27-0", repr(candidates))
        self.assertNotIn("watch", repr(candidates))

    def test_rejects_missing_ios_runtime_and_iphone(self):
        self.assertEqual(module.simulator_candidates([], self.devices), [])
        self.assertEqual(module.simulator_candidates(self.runtimes, []), [])
        with self.assertRaisesRegex(RuntimeError, "No available installed"):
            module.create_simulator(lambda *args: '{"runtimes":[]}' if args[-1] == "runtimes" else '{"devicetypes":[]}')

    def test_retries_unsupported_device_model_and_returns_uuid_only(self):
        import json
        calls = []
        uid = "123e4567-e89b-12d3-a456-426614174000"
        def fake(*args):
            calls.append(args)
            if args == ("list", "-j", "runtimes"):
                return json.dumps({"runtimes": self.runtimes})
            if args == ("list", "-j", "devicetypes"):
                return json.dumps({"devicetypes": self.devices})
            if args[0] == "create" and args[2] == "iphone17":
                raise subprocess.CalledProcessError(1, list(args))
            if args[0] == "create" and args[2] == "iphone16":
                return uid + "\n"
            raise AssertionError(args)
        self.assertEqual(module.create_simulator(fake),
                         (uid, "com.apple.CoreSimulator.SimRuntime.iOS-26-5", "iPhone 16 Pro"))
        self.assertEqual(calls[2][0], "create")

    def test_rejects_invalid_simctl_uuid(self):
        import json
        def fake(*args):
            if args[-1] == "runtimes":
                return json.dumps({"runtimes": self.runtimes[:1]})
            if args[-1] == "devicetypes":
                return json.dumps({"devicetypes": self.devices[1:2]})
            return "not-a-uuid"
        with self.assertRaisesRegex(RuntimeError, "Cannot create"):
            module.create_simulator(fake)

    def test_workflow_has_no_distribution_secret_or_false_release_paths(self):
        path = ROOT / ".github/workflows/apple-preview.yml"
        content = path.read_text(encoding="utf-8")
        for required in ("macos-latest", "apple_simulator_ci.py",
                         "xcrun simctl boot", "xcrun simctl install",
                         "xcrun simctl launch", "flutter build ios --simulator",
                         "flutter build ios --release --no-codesign",
                         "cargo tauri build --bundles app",
                         "NO-TDLIB", "actions/upload-artifact"):
            self.assertIn(required, content)
        for forbidden in ("APPLE_CERTIFICATE", "APPLE_ID_PASSWORD",
                          "gh release create", "flutter build ipa",
                          "security import", "provisioning-profile"):
            self.assertNotIn(forbidden, content)


if __name__ == "__main__":
    unittest.main()
