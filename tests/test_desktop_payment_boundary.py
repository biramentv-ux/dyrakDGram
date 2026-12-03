"""Guarantee the production desktop entry point cannot register fake payment bypasses."""
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
MAIN = ROOT / "src-tauri" / "src" / "main.rs"


class DesktopPaymentBoundaryTests(unittest.TestCase):
    def test_only_one_executable_entry_point(self):
        text = MAIN.read_text(encoding="utf-8")
        self.assertEqual(text.count("fn main()"), 1)
        self.assertEqual(text.count("tauri::Builder::default()"), 1)

    def test_no_fake_stars_or_payment_bypass_api_in_production(self):
        text = MAIN.read_text(encoding="utf-8")
        for forbidden in (
            "mod payment_plugins",
            "bypass_payment",
            "unlock_feature",
            "generate_transaction",
            "payment_plugins_initializer",
            "tauri_plugin_storeydown",
            "initialize_payment_system",
        ):
            with self.subTest(forbidden=forbidden):
                self.assertNotIn(forbidden, text)

    def test_dormant_bypass_source_is_not_shipped(self):
        self.assertFalse((ROOT / "src-tauri" / "src" / "plugins" / "payment_plugins.rs").exists())
        for relative in (
            "MK_FuckPaymentsPlugin.cpp",
            "FakePaymentInterceptorPlugin.cpp",
            "UnlockStarsContentPlugin.cpp",
            "LocalTelegramPremiumPlugin.cpp",
            "src-tauri/plugins/fake_stars_generator",
            "src-tauri/plugins/mk_fuck_payments",
            "src/plugins/PaymentPlugins",
            "src/plugins/FakeStarsGenerator",
            "plugins/nsfw_image_generator",
            "npm-cache",
            "unsloth-tmp",
            ".unsloth_attachments",
            "README_BG.md",
            "ENHANCED_README.md",
        ):
            with self.subTest(relative=relative):
                self.assertFalse((ROOT / relative).exists(), relative)



if __name__ == "__main__":
    unittest.main()
