"""Fail-closed six-platform developer preview artifact packaging tests."""
import tempfile
import unittest
from pathlib import Path

from scripts.build_release_manifest import manifest, publish_metadata

VERSION = "v0.5.0-alpha.1"
COMMIT = "a" * 40
ROOT = f"dyrakDGram-{VERSION}"
SAMPLES = {
    "desktop-windows": f"{ROOT}-windows-X64-requires-TDLib.zip",
    "desktop-macos": f"{ROOT}-macos-ARM64-requires-TDLib.tar.gz",
    "desktop-linux": f"{ROOT}-linux-X64-requires-TDLib.tar.gz",
    "browser": f"{ROOT}-web-TDWeb.zip",
    "android": f"{ROOT}-android-debug-NO-TDLIB.apk",
    "ios": f"{ROOT}-ios-unsigned-NO-TDLIB.zip",
}


class ReleaseManifestTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.dir = Path(self.temp.name)
        for target, name in SAMPLES.items():
            (self.dir / name).write_bytes(("fake-payload-" + target).encode())
        (self.dir / "RELEASE_NOTES.md").write_text("TEST ONLY", encoding="utf-8")

    def tearDown(self):
        self.temp.cleanup()

    def test_full_six_platform_manifest_has_true_caveats_and_exact_hashes(self):
        data = publish_metadata(self.dir, VERSION, COMMIT)
        self.assertEqual({x["target"] for x in data["targets"]}, set(SAMPLES))
        self.assertFalse(data["production_release_approved"])
        self.assertFalse(data["native_tdlib_bundled"])
        self.assertFalse(data["physical_device_telegram_login_verified"])
        self.assertEqual(data["commit_sha"], COMMIT)
        hashes = (self.dir / "SHA256SUMS").read_text().splitlines()
        self.assertEqual(len(hashes), 6)
        self.assertTrue(all(len(item.split()[0]) == 64 for item in hashes))
        self.assertEqual(manifest(self.dir, VERSION, COMMIT), data)

    def test_missing_platform_fails(self):
        (self.dir / SAMPLES["ios"]).unlink()
        with self.assertRaisesRegex(ValueError, "ios"):
            manifest(self.dir, VERSION, COMMIT)

    def test_empty_archives_fail(self):
        (self.dir / SAMPLES["browser"]).write_bytes(b"")
        with self.assertRaisesRegex(ValueError, "empty"):
            manifest(self.dir, VERSION, COMMIT)

    def test_unreviewed_file_fails(self):
        (self.dir / "surprise-installer.exe").write_bytes(b"bad")
        with self.assertRaisesRegex(ValueError, "Unreviewed"):
            manifest(self.dir, VERSION, COMMIT)

    def test_duplicate_platform_fails(self):
        (self.dir / f"{ROOT}-windows-ARM64-requires-TDLib.zip").write_bytes(b"second")
        with self.assertRaisesRegex(ValueError, "Windows|windows"):
            manifest(self.dir, VERSION, COMMIT)

    def test_symlinked_artifact_fails(self):
        path = self.dir / SAMPLES["android"]
        path.unlink()
        path.symlink_to(self.dir / SAMPLES["browser"])
        with self.assertRaisesRegex(ValueError, "symlinked"):
            manifest(self.dir, VERSION, COMMIT)

    def test_unpinned_version_or_sha_fails(self):
        with self.assertRaisesRegex(ValueError, "Version"):
            manifest(self.dir, "latest", COMMIT)
        with self.assertRaisesRegex(ValueError, "40-character"):
            manifest(self.dir, VERSION, "main")


if __name__ == "__main__":
    unittest.main()
