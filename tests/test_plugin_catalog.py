"""Protect the 105-feature historical inventory from invented completion."""
import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class PluginCatalogTest(unittest.TestCase):
    def setUp(self):
        self.catalog = json.loads((ROOT / "shared/plugins/legacy_catalog.json").read_text())

    def test_full_inventory_has_unique_ids_and_truthful_statuses(self):
        plugins = self.catalog["legacy_plugins"]
        self.assertEqual(len(plugins), 105)
        self.assertEqual([p["legacy_number"] for p in plugins], list(range(1, 106)))
        self.assertEqual(len({p["id"] for p in plugins}), 105)
        self.assertEqual(self.catalog["total_integrated_all_platforms"], 0)
        self.assertEqual(sum(p["desktop"] == "source_implemented_data_only"
                             for p in plugins), 1)
        self.assertEqual(self.catalog["total_source_integrated_all_platforms"], 24)
        self.assertEqual(self.catalog["stage2_source_implemented_flutter"], 5)
        self.assertEqual(self.catalog["stage2_new_browser_webview"], 1)
        self.assertEqual(self.catalog["stage3_selected_pack_size"], 10)
        self.assertEqual(self.catalog["stage3_source_implemented_flutter"], 10)
        self.assertEqual(self.catalog["stage4_source_implemented_flutter"], 8)
        self.assertEqual(self.catalog["stage4_source_implemented_browser_webview"], 8)
        self.assertEqual(sum(p["android"] == "source_implemented_data_only"
                             for p in plugins), 1)
        self.assertEqual(sum(p["ios"] == "source_implemented_data_only"
                             for p in plugins), 1)
        self.assertEqual(sum(p["android"] == "source_implemented_flutter" for p in plugins), 23)
        self.assertEqual(sum(p["ios"] == "source_implemented_flutter" for p in plugins), 23)
        self.assertFalse(any(p["android"] == "verified" or p["ios"] == "verified"
                             for p in plugins))

    def test_entitlement_bypass_not_enabled(self):
        for entry in self.catalog["legacy_plugins"][:4]:
            self.assertEqual(entry["desktop"], "not_integrated")
            self.assertIn("cannot be bypassed", entry["reason"])


if __name__ == "__main__":
    unittest.main()
