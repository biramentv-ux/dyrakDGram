"""Regression tests for unified six-client archive, SHA evidence and release denial."""
from __future__ import annotations
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("six_client_candidate", ROOT / "scripts/six_client_candidate.py")
assert spec and spec.loader
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
COMMIT = "a" * 40


def snapshot(success=True):
    runs = []
    for i, name in enumerate(module.WORKFLOWS.values()):
        runs.append({
            "name": name, "id": 100 + i,
            "head_sha": COMMIT, "event": "push", "head_branch": "main",
            "status": "completed" if success or i != 2 else "queued",
            "conclusion": "success" if success or i != 2 else None,
        })
    return {"workflow_runs": runs}


class SixClientCandidateTests(unittest.TestCase):
    def test_selects_only_exact_main_success_and_all_four_workflows(self):
        selected = module.select_successful_runs(snapshot(), COMMIT)
        self.assertEqual(set(selected), set(module.WORKFLOWS))
        self.assertEqual(len(set(selected.values())), 4)
        for mutation in (
            lambda s: s["workflow_runs"][0].update({"head_sha": "b"*40}),
            lambda s: s["workflow_runs"][0].update({"head_branch": "PR"}),
            lambda s: s["workflow_runs"][0].update({"event": "workflow_dispatch"}),
            lambda s: s["workflow_runs"][0].update({"conclusion": "failure"}),
            lambda s: s["workflow_runs"].pop(),
        ):
            bad = snapshot()
            mutation(bad)
            with self.assertRaisesRegex(ValueError, "Missing completed successful|Latest native CI is not successful"):
                module.select_successful_runs(bad, COMMIT)
        old_pass_new_fail = snapshot()
        older = dict(old_pass_new_fail["workflow_runs"][0])
        older["id"] = 900
        latest = dict(older, id=901, conclusion="failure")
        old_pass_new_fail["workflow_runs"] = [older, latest] + old_pass_new_fail["workflow_runs"][1:]
        with self.assertRaisesRegex(ValueError, "Latest native CI is not successful"):
            module.select_successful_runs(old_pass_new_fail, COMMIT)
        latest["conclusion"] = None
        latest["status"] = "in_progress"
        with self.assertRaisesRegex(ValueError, "Latest native CI is not successful"):
            module.select_successful_runs(old_pass_new_fail, COMMIT)
        with self.assertRaisesRegex(ValueError, "commit SHA"):
            module.select_successful_runs(snapshot(), "badsha")

    @staticmethod
    def fixture(stage: Path) -> None:
        short = COMMIT[:12]
        names = {
            "windows": ["dyrak-win-unsigned.exe"],
            "linux": ["dyrak-linux-official.tar.gz"],
            "macos": [f"dyrakDGram-macos-native-TDLib-{short}-NOT-SIGNED-NO-REAL-ACCOUNT.zip"],
            "android": [f"dyrakDGram-android-TDLib-{short}-DEBUG-NO-REAL-ACCOUNT.apk"],
            "ios": [
                f"dyrakDGram-ios-device-TDLib-{short}-NOT-SIGNED-NO-REAL-ACCOUNT.zip",
                f"dyrakDGram-ios-simulator-TDLib-{short}-NOT-SIGNED-NO-REAL-ACCOUNT.zip",
                f"official-tdlib-ios-xcframework-{short}.zip",
            ],
            "web": [f"dyrakDGram-web-TDWeb-{short}.zip"],
        }
        for target, files in names.items():
            folder = stage / target
            folder.mkdir(parents=True)
            for name in files:
                (folder / name).write_bytes(b"fixture-not-a-real-build")

    def test_archive_exact_six_platforms_and_explicit_nonrelease(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            stage = root / "stage"
            stage.mkdir()
            self.fixture(stage)
            out = root / "bundle.zip"
            report = module.build_candidate(stage, out, COMMIT)
            self.assertFalse(report["production_release_approved"])
            self.assertFalse(report["signed_release"])
            self.assertFalse(report["real_telegram_accounts_verified"])
            self.assertEqual(report["platforms"], list(module.TARGETS))
            self.assertEqual(len(report["artifacts"]), 8)
            with zipfile.ZipFile(out) as bundle:
                actual = json.loads(bundle.read("CANDIDATE_MANIFEST.json"))
                self.assertEqual(actual["source_commit"], COMMIT)
                coverage = actual["feature_inventory"]
                self.assertEqual(coverage["kind"], "catalogue-not-runtime-evidence")
                self.assertEqual(len(coverage["community_features"]), 64)
                self.assertEqual(len(coverage["plugin_catalogue"]), 105)
                self.assertEqual(sum(row["counts_as_distinct_delivery"]
                                     for row in coverage["plugin_catalogue"]), 102)
                self.assertEqual(
                    {row["id"] for row in coverage["community_features"]
                     if row["status"] == "blocked_claim"},
                    {"server_limit_bypass", "hidden_group_members"},
                )
                self.assertEqual(len(bundle.namelist()), 10)
                self.assertIn("ios/", bundle.read("SHA256SUMS").decode())
            with self.assertRaisesRegex(ValueError, "overwrite"):
                module.build_candidate(stage, out, COMMIT)

    def test_missing_platform_device_or_unexpected_symlink_fail_closed(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            stage = root / "stage"
            stage.mkdir()
            self.fixture(stage)
            missing = next((stage/"android").glob("*.apk"))
            missing.unlink()
            with self.assertRaisesRegex(ValueError, "Empty android|verified android"):
                module.build_candidate(stage, root/"out.zip", COMMIT)
            self.assertFalse((root/"out.zip").exists())
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            stage = root / "stage"
            stage.mkdir()
            self.fixture(stage)
            (stage/"windows"/"external").symlink_to(root)
            with self.assertRaisesRegex(ValueError, "symlink"):
                module.build_candidate(stage, root/"out.zip", COMMIT)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            stage = root / "stage"
            stage.mkdir()
            self.fixture(stage)
            next((stage/"ios").glob("*ios-device*.zip")).unlink()
            with self.assertRaisesRegex(ValueError, "ios artifact"):
                module.build_candidate(stage, root/"out.zip", COMMIT)

    def test_windows_native_uses_vs_version_independent_cmake(self):
        script = (ROOT / "scripts/build_official_tdlib_windows.ps1").read_text()
        self.assertIn("'Ninja'", script)
        self.assertIn("CMAKE_BUILD_TYPE=Release", script)
        self.assertIn("Get-Command cl.exe", script)
        self.assertNotIn("Visual Studio 17 2022", script)
        workflow = (ROOT / ".github/workflows/native-tdlib-windows-android.yml").read_text()
        self.assertIn("Verify version-neutral Ninja + MSVC toolchain", workflow)

    def test_apple_versioned_dylib_symlinks_handled(self):
        build = (ROOT/"scripts/build_official_tdlib_apple.sh").read_text()
        self.assertIn(r"\( -type f -o -type l \)", build)
        self.assertEqual(build.count('cp -L "$BIN"'), 2)
        self.assertNotIn("-name libtdjson.dylib -type f", build)

    def test_workflow_never_publishes_unsigned_prerelease(self):
        yml = (ROOT/".github/workflows/six-client-candidate.yml").read_text()
        for expected in (
            "Official native TDLib Windows and Android builds (developer only)",
            "Pinned official TDLib Linux native ABI + executable preview",
            "Official pinned TDLib Apple ABI and native developer previews",
            "Telegram Browser TDWeb checks", "gh run download",
            "six_client_candidate.py", "build_browser.mjs", "browser_chromium.test.mjs",
            "upload-artifact@v4", "release_gate.mjs",
        ):
            self.assertIn(expected, yml)
        for forbidden in ("gh release create", "gh release upload", "security import",
                          "flutter build ipa", "--prerelease", "PRODUCTION_READY=true"):
            self.assertNotIn(forbidden, yml)


if __name__ == "__main__":
    unittest.main()
