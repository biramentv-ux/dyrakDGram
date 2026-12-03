"""Desktop no longer parses untrusted exDesktop archives."""
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]


class ZipSecurityTests(unittest.TestCase):
    def test_untrusted_zip_parser_is_not_a_direct_dependency(self):
        manifest = (ROOT / "src-tauri/Cargo.toml").read_text(encoding="utf-8")
        self.assertNotIn("zip =", manifest)
        self.assertNotIn('version = "2.4"', manifest)

    def test_foreign_plugin_packages_are_not_accepted(self):
        self.assertFalse((ROOT / "src-tauri/src/foreign_plugin_inspector.rs").exists())
        self.assertFalse((ROOT / "mobile/lib/foreign_plugin_quarantine.dart").exists())
        main = (ROOT / "src-tauri/src/main.rs").read_text(encoding="utf-8")
        self.assertNotIn("telegram_foreign_plugin_", main)
        self.assertNotIn("foreign_plugin_inspector", main)

    def test_rustsec_fail_closed_not_silently_ignored(self):
        flow = (ROOT / ".github/workflows/dependency-security.yml").read_text(encoding="utf-8")
        self.assertIn("cargo audit --json", flow)
        self.assertNotIn("cargo audit --json || true", flow)
        self.assertNotIn("continue-on-error: true", flow)


if __name__ == "__main__":
    unittest.main()
