"""105 historical claims and 102 distinct delivery units are not inflated."""
import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class PluginScopeTest(unittest.TestCase):
    def setUp(self):
        self.inventory = json.loads((ROOT / "shared/plugins/legacy_catalog.json").read_text())
        self.scope = json.loads((ROOT / "shared/plugins/release_scope.json").read_text())

    def test_every_claim_has_a_unique_record_and_shared_units_are_not_double_counted(self):
        claims = self.inventory["legacy_plugins"]
        entries = self.scope["entries"]
        self.assertEqual(len(claims), len(entries))
        self.assertEqual(self.scope["catalog_claim_count"], 105)
        self.assertEqual(self.scope["unique_delivery_unit_count"], 102)
        self.assertEqual(
            [(x["legacy_number"], x["legacy_id"]) for x in entries],
            [(x["legacy_number"], x["id"]) for x in claims]
        )
        unit_ids = {x["canonical_delivery_id"] for x in entries}
        self.assertEqual(len(unit_ids), 102)
        self.assertEqual(sum(x["counts_as_distinct_delivery"] for x in entries), 102)
        for x in entries:
            self.assertIn(x["canonical_delivery_id"], {c["id"] for c in claims})
            self.assertNotEqual(x["approval_status"], "approved")
            self.assertNotEqual(x["implementation_status"], "device_verified")

    def test_payment_and_stars_claims_are_explicitly_blocked(self):
        for x in self.scope["entries"][:4]:
            self.assertEqual(x["decision"], "blocked_claim")
            self.assertEqual(x["approval_status"], "blocked")
            self.assertIn("official Telegram", x["lawful_alternative"])

    def test_spotify_cannot_be_claimed_as_unofficial_download(self):
        item = self.scope["entries"][4]
        self.assertEqual(item["decision"], "official_api_required")
        self.assertIn("Official Spotify", item["lawful_alternative"])


if __name__ == "__main__":
    unittest.main()
