import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]

class UpstreamFeatureScopeTest(unittest.TestCase):
    def test_no_double_count_or_fabricated_device_coverage(self):
        data=json.loads((ROOT/"shared/community_feature_matrix.json").read_text())
        items=data["features"]
        self.assertEqual(data["count"],len(items))
        self.assertGreaterEqual(len(items),55)
        self.assertEqual(len({x["id"] for x in items}),len(items))
        self.assertEqual(sum(data["status_totals"].values()),len(items))
        self.assertIn("source_implemented",data["status_totals"])
        self.assertTrue(all(all(v=="unverified" for v in x["platforms"].values()) for x in items))
        self.assertTrue(all(not x["signed_build_evidence"] and not x["physical_device_evidence"] for x in items))
    def test_server_enforcements_never_claimed_complete(self):
        data=json.loads((ROOT/"shared/community_feature_matrix.json").read_text())
        entries={x["id"]:x for x in data["features"]}
        for blocked in ("server_limit_bypass","hidden_group_members"):
            self.assertEqual(entries[blocked]["status"],"blocked_claim")
        self.assertEqual(entries["premium_cosmetics"]["status"],"not_implemented")
        self.assertEqual(entries["streamer_os_capture"]["status"],"not_implemented")
        self.assertEqual(entries["streamer_ui_redaction"]["status"],"source_implemented")
        self.assertEqual(entries["anti_recall"]["status"],"not_implemented")

if __name__=="__main__":
    unittest.main()
