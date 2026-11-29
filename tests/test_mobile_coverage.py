"""Keep the mobile coverage gate fail-closed and source-complete."""
import pathlib
import tempfile
import unittest
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "scripts"))
from mobile_coverage import line_coverage  # noqa: E402


class MobileCoverageTest(unittest.TestCase):
    def test_all_source_files_are_required_and_hits_are_counted(self):
        sources = sorted(p for p in pathlib.Path("mobile/lib").glob("*.dart")
                         if p.name != "i18n_packs.dart")
        self.assertTrue(sources)
        blocks = []
        for i, source in enumerate(sources):
            hit = 0 if i == 0 else 1
            blocks.append(
                f"SF:{source.as_posix()}\nDA:1,{hit}\nDA:2,1\nend_of_record\n"
            )
        with tempfile.TemporaryDirectory() as folder:
            output = pathlib.Path(folder) / "coverage.lcov"
            output.write_text("".join(blocks), encoding="utf-8")
            hit, total = line_coverage(output)
        self.assertEqual(total, 2 * len(sources))
        self.assertEqual(hit, total - 1)

    def test_missing_source_is_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            output = pathlib.Path(folder) / "coverage.lcov"
            output.write_text("SF:lib/main.dart\nDA:1,1\n", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "does not include"):
                line_coverage(output)

    def test_malformed_line_is_rejected(self):
        sources = sorted(pathlib.Path("mobile/lib").glob("*.dart"))
        lines = [f"SF:{p.as_posix()}\nDA:1,1\n" for p in sources]
        lines.append("DA:invalid\n")
        with tempfile.TemporaryDirectory() as folder:
            output = pathlib.Path(folder) / "coverage.lcov"
            output.write_text("".join(lines), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "Invalid LCOV"):
                line_coverage(output)


if __name__ == "__main__":
    unittest.main()
