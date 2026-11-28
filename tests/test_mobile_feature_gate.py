import importlib.util
import pathlib
import unittest
import json

ROOT = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location(
    "mobile_feature_gate", ROOT / "scripts/mobile_feature_gate.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


class FeatureGateTest(unittest.TestCase):
    def setUp(self):
        self.matrix = json.loads((ROOT / "mobile/FEATURE_MATRIX.json").read_text())

    def test_matrix_is_well_formed_and_not_falsely_verified(self):
        entries = mod.validate(self.matrix)
        self.assertGreater(len(entries), 35)
        self.assertTrue(all(f["status"] != "device_verified" for f in entries))

    def test_no_coverage_claim_without_both_device_proofs(self):
        matrix = json.loads(json.dumps(self.matrix))
        matrix["features"][0]["status"] = "device_verified"
        with self.assertRaisesRegex(ValueError, "missing evidence"):
            mod.validate(matrix)
        matrix["features"][0]["evidence"] = [{
            "platform": "android", "run_url": "https://example.com",
            "commit_sha": "a" * 40
        }]
        with self.assertRaisesRegex(ValueError, "both devices"):
            mod.validate(matrix)

    def test_duplicate_feature_detected(self):
        matrix = json.loads(json.dumps(self.matrix))
        matrix["features"].append(matrix["features"][0])
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            mod.validate(matrix)


if __name__ == "__main__":
    unittest.main()
