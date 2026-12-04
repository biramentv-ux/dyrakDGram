"""Prevent reintroducing a repository-wide MIT license by accident.

This does not change or remove separate licenses for vendored/external libraries.
"""
import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
PROJECT_PACKAGES = (
    "web/package.json",
    "web/browser/package.json",
    "src/plugins/SpotifyDirectDownload/package.json",
)


class NoRepositoryLicenseTest(unittest.TestCase):
    def test_no_root_license_file(self):
        for name in ("LICENSE", "LICENSE.md", "LICENSE.txt", "LICENCE",
                     "COPYING", "UNLICENSE"):
            self.assertFalse((ROOT / name).exists(), name)

    def test_project_own_package_manifests_do_not_claim_mit(self):
        for name in PROJECT_PACKAGES:
            package = json.loads((ROOT / name).read_text(encoding="utf-8"))
            self.assertNotIn("license", package, name)
        lock = json.loads((ROOT / "web/package-lock.json").read_text(encoding="utf-8"))
        self.assertNotIn("license", lock["packages"][""])
        cargo = (ROOT / "src-tauri/Cargo.toml").read_text(encoding="utf-8")
        self.assertIsNone(re.search(r"^license\s*=", cargo, re.MULTILINE))
        docker = (ROOT / "packaging/Dockerfile").read_text(encoding="utf-8")
        self.assertNotIn("org.opencontainers.image.licenses=", docker)

    def test_no_broken_public_license_link(self):
        webpage = (ROOT / "web/index.html").read_text(encoding="utf-8")
        self.assertNotIn("/blob/main/LICENSE", webpage)
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        self.assertNotIn("MIT за кода в репото", readme)

    def test_external_dependency_license_not_removed(self):
        # The repository license removal cannot waive TDLib or other licenses.
        self.assertTrue((ROOT / "apple/tdlib_flutter_plugin/ios/"
                         "TDLIB_LICENSE_1_0.txt").is_file())


if __name__ == "__main__":
    unittest.main()
