"""Ensure untrusted ZIP parsing uses fixed Rust ZIP9 with strict consistency checks."""
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]


class ZipSecurityTests(unittest.TestCase):
    def test_security_pinned_zip_version_is_not_known_vulnerable(self):
        manifest = (ROOT / "src-tauri/Cargo.toml").read_text(encoding="utf-8")
        self.assertRegex(manifest, r'(?m)^zip = \{ version = "=9\.9\.0", default-features = false, features = \["deflate"\] \}$')
        self.assertNotIn('version = "2.4"', manifest)

    def test_foreign_plugins_check_archive_consistency_and_block_overlap(self):
        src = (ROOT / "src-tauri/src/foreign_plugin_inspector.rs").read_text(encoding="utf-8")
        self.assertIn("validate_header_consistency()", src)
        self.assertIn("has_overlapping_files()", src)
        self.assertIn("f.is_symlink()", src)
        self.assertIn('map_err(|_| "Invalid Elyx/EAF ZIP member name")?', src)
        self.assertIn("MAX_TOTAL_DECOMPRESSED", src)
        self.assertIn("MAX_PACKAGE", src)
        self.assertIn('execution_permitted:false', src)
        # Inspect only: never write archive members to the filesystem.
        self.assertNotRegex(src, r'\.extract\s*\(')
        self.assertNotRegex(src, r'\.extract_file\s*\(')

    def test_rustsec_fail_closed_not_silently_ignored(self):
        flow=(ROOT / ".github/workflows/dependency-security.yml").read_text(encoding="utf-8")
        self.assertIn("cargo audit --json", flow)
        self.assertNotIn("cargo audit --json || true", flow)
        self.assertNotIn("continue-on-error: true", flow)


if __name__=="__main__":
    unittest.main()
