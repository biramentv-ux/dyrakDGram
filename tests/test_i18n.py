"""Check complete locale parity, generated bundles, and public HTML chrome coverage."""
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from generate_i18n import load_catalog, build_files

CYRILLIC = re.compile(r"[А-Яа-яЁё]")
ATTRIBUTES = {"title", "placeholder", "aria-label"}


class HtmlChrome(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.values = []
        self.ignored = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "noscript"):
            self.ignored += 1
        for name, value in attrs:
            if name in ATTRIBUTES and value and CYRILLIC.search(value):
                self.values.append(value.strip())

    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript"):
            self.ignored -= 1

    def handle_data(self, data):
        if not self.ignored and data.strip() and CYRILLIC.search(data):
            self.values.append(data.strip())


class LanguageCatalogTests(unittest.TestCase):
    def test_all_three_language_packs_are_complete(self):
        data = load_catalog()
        self.assertEqual(data["locales"], ["bg", "en", "ru"])
        self.assertGreaterEqual(len(data["messages"]), 190)
        for value in data["messages"].values():
            self.assertEqual(set(value), {"bg", "en", "ru"})
            for locale in data["locales"]:
                self.assertTrue(value[locale].strip())

    def test_web_and_flutter_generated_files_are_current(self):
        expected = build_files(load_catalog())
        for path, content in expected.items():
            with self.subTest(path=path.name):
                self.assertTrue(path.is_file())
                self.assertEqual(path.read_text(encoding="utf8"), content)

    def test_all_static_bulgarian_html_text_and_accessibility_attrs_are_translated(self):
        parser = HtmlChrome()
        parser.feed((ROOT / "web/app/index.html").read_text(encoding="utf8"))
        keys = set(load_catalog()["messages"])
        missing = sorted(set(parser.values) - keys)
        self.assertFalse(missing, f"Missing desktop/browser Bulgarian UI translations: {missing}")

    def test_fallback_is_explicitly_bulgarian_not_a_fake_english_translation(self):
        data = load_catalog()
        self.assertEqual(data["messages"]["Изпрати"]["en"], "Send")
        self.assertEqual(data["messages"]["Изпрати"]["ru"], "Отправить")
        self.assertEqual(data["messages"]["Изпрати"]["bg"], "Изпрати")
        for key, row in data["messages"].items():
            for lang in ("en", "ru"):
                self.assertNotEqual(row[lang], "", (key, lang))


if __name__ == "__main__":
    unittest.main()
