"""Synthetic six-client files test packaging checks only, NEVER actual release binaries."""
from __future__ import annotations
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SHA = "a" * 40


def import_script(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / (name + ".py"))
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


candidate = import_script("six_client_candidate")
release = import_script("stage_six_client_prerelease")


def fixture(stage: Path):
    short = SHA[:12]
    expected = {
        "windows": ["developer-setup.exe"],
        "linux": ["developer-preview.tar.gz"],
        "macos": [f"dyrakDGram-macos-native-TDLib-{short}-NOT-SIGNED-NO-REAL-ACCOUNT.zip"],
        "android": [f"dyrakDGram-android-TDLib-{short}-DEBUG-NO-REAL-ACCOUNT.apk"],
        "ios": [
            f"dyrakDGram-ios-device-TDLib-{short}-NOT-SIGNED-NO-REAL-ACCOUNT.zip",
            f"dyrakDGram-ios-simulator-TDLib-{short}-NOT-SIGNED-NO-REAL-ACCOUNT.zip",
            f"official-tdlib-ios-xcframework-{short}.zip",
        ],
        "web": [f"dyrakDGram-web-TDWeb-{short}.zip"],
    }
    for os_name, filenames in expected.items():
        (stage / os_name).mkdir(parents=True)
        for filename in filenames:
            (stage / os_name / filename).write_bytes(b"UNIT_TEST_BYTES_NOT_NATIVE_SOFTWARE")


class SixClientAlpha2Tests(unittest.TestCase):
    def build(self, root: Path):
        stage = root / "stage"
        stage.mkdir()
        fixture(stage)
        package = root / "archive.zip"
        candidate.build_candidate(stage, package, SHA)
        return package

    def test_six_real_platform_labels_and_six_direct_downloads(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            bundle = self.build(root)
            dest = root / "release"
            report = release.stage_release(bundle, dest, SHA)
            self.assertEqual(report["version"], "v0.5.0-alpha.2")
            self.assertEqual(set(report["platforms"]), set(release.PLATFORMS))
            self.assertEqual(len(report["direct_downloads"]), 6)
            self.assertFalse(report["production_release_approved"])
            self.assertFalse(report["signed_release"])
            self.assertFalse(report["ios_ipa_installable_on_physical_iphone"])
            self.assertFalse(report["real_telegram_e2e_independently_verified"])
            self.assertTrue((dest / "SHA256SUMS").is_file())
            self.assertEqual(len((dest / "SHA256SUMS").read_text().splitlines()), 7)
            self.assertEqual(len(list(dest.glob("*UNSIGNED*"))), 6)
            self.assertTrue((dest / "archive.zip").is_file())
            for row in report["direct_downloads"]:
                self.assertTrue((dest / row["file"]).is_file())

    def test_bad_sha_and_replay_cannot_repackage_six_clients(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            bundle = self.build(root)
            with self.assertRaisesRegex(ValueError, "SHA"):
                release.stage_release(bundle, root / "wrong", "not-a-sha")
            with self.assertRaisesRegex(ValueError, "source SHA"):
                release.stage_release(bundle, root / "wrong", "b"*40)
            output = root / "new"
            release.stage_release(bundle, output, SHA)
            with self.assertRaisesRegex(ValueError, "overwrite"):
                release.stage_release(bundle, output, SHA)

    def test_tampered_native_bytes_do_not_become_release(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            original = self.build(root)
            corrupted = root / "corrupt.zip"
            with zipfile.ZipFile(original) as inp, zipfile.ZipFile(corrupted, "w") as out:
                for name in inp.namelist():
                    content = inp.read(name)
                    if name.startswith("windows/") and name.endswith(".exe"):
                        content += b"TAMPER"
                    out.writestr(name, content)
            with self.assertRaisesRegex(ValueError, "size mismatched|SHA256 mismatched"):
                release.stage_release(corrupted, root / "failure", SHA)

    def test_fake_production_approval_is_rejected(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            original = self.build(root)
            bad = root / "lie.zip"
            with zipfile.ZipFile(original) as inp, zipfile.ZipFile(bad, "w") as out:
                for name in inp.namelist():
                    content = inp.read(name)
                    if name == "CANDIDATE_MANIFEST.json":
                        report = json.loads(content)
                        report["production_release_approved"] = True
                        content = json.dumps(report).encode()
                    out.writestr(name, content)
            with self.assertRaisesRegex(ValueError, "nonproduction claims"):
                release.stage_release(bad, root / "rejected", SHA)

    def test_publisher_is_immutable_exact_source_release_only(self):
        yml = (ROOT / ".github/workflows/publish-six-client-alpha2.yml").read_text()
        for expected in ("v0.5.0-alpha.2", "source-candidate",
                         "gh run download", "stage_six_client_prerelease.py",
                         "scripts/six_client_candidate.py", "--latest=false",
                         "--prerelease", "release-upload/*", "sha256sum -c SHA256SUMS",
                         "Dependency vulnerabilities and license change screening"):
            self.assertIn(expected, yml)
        self.assertNotIn("--release\n", yml, "This is developer, NOT production release")
        self.assertNotIn("--clobber", yml)
        self.assertNotIn("gh release upload", yml)


if __name__ == "__main__":
    unittest.main()
