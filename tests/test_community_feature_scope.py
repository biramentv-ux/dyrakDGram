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
    def test_explicit_per_feature_acceptance_permissions_and_data_handling(self):
        data=json.loads((ROOT/"shared/community_feature_matrix.json").read_text())
        self.assertEqual(data["schema_version"],2)
        self.assertEqual(data["count"],64)
        self.assertFalse(data["browser_release_gate"]["independent_review_approved"])
        self.assertFalse(data["browser_release_gate"]["safari_iphone_real_login_verified"])
        allowed={"windows","macos","linux","android","ios","web"}
        for f in data["features"]:
            self.assertTrue(f["acceptance"]["functional"][0].strip(),f["id"])
            self.assertTrue(f["acceptance"]["negative"][0].strip(),f["id"])
            self.assertIn("native_device_test",f["acceptance"]["evidence_required"])
            self.assertEqual(set(f["platform_behavior"]),allowed)
            self.assertTrue(all(not b["verified_on_device"] for b in f["platform_behavior"].values()))
            self.assertIn("account_isolation",f["data_handling"])
            self.assertEqual(f["data_handling"]["export"],"off_by_default")
            self.assertIn("activation",f["consent"])
            self.assertFalse(f["consent"]["default_enabled"])
            self.assertFalse(f["release_review"]["owner_approved"])
        items={f["id"]:f for f in data["features"]}
        self.assertEqual(items["scheduling"]["status"],"source_implemented")
        self.assertEqual(items["anti_recall"]["data_handling"]["storage"],
                         "encrypted_account_scoped_local_opt_in")
        self.assertEqual(items["server_limit_bypass"]["consent"]["activation"],"not_permitted")

    def test_server_enforcements_never_claimed_complete(self):
        data=json.loads((ROOT/"shared/community_feature_matrix.json").read_text())
        entries={x["id"]:x for x in data["features"]}
        for blocked in ("server_limit_bypass","hidden_group_members"):
            self.assertEqual(entries[blocked]["status"],"blocked_claim")
        self.assertEqual(entries["premium_cosmetics"]["status"],"not_implemented")
        self.assertEqual(entries["streamer_os_capture"]["status"],"not_implemented")
        self.assertEqual(entries["streamer_ui_redaction"]["status"],"source_implemented")
        self.assertEqual(entries["anti_recall"]["status"],"partial_source")
        self.assertEqual(entries["edit_history"]["status"],"partial_source")
        self.assertEqual(entries["anti_recall"]["data_handling"]["storage"],"encrypted_account_scoped_local_opt_in")
        self.assertTrue(all(not x["physical_device_evidence"] for x in (entries["anti_recall"],entries["edit_history"])))

if __name__=="__main__":
    unittest.main()
