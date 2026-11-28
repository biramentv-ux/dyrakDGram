"""Network-free unit coverage for the native TDLib smoke-test state parser."""
import importlib.util
from pathlib import Path
import unittest

source = Path(__file__).resolve().parent.parent / "scripts" / "tdlib_native_smoke.py"
spec = importlib.util.spec_from_file_location("tdlib_native_smoke", source)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class TDLibSmokeParserTests(unittest.TestCase):
    def test_authorization_update(self):
        self.assertEqual(
            module.authorization_kind({
                "@type": "updateAuthorizationState",
                "authorization_state": {"@type": "authorizationStateWaitTdlibParameters"}
            }),
            "authorizationStateWaitTdlibParameters",
        )

    def test_direct_authorization_state(self):
        self.assertEqual(
            module.authorization_kind({"@type": "authorizationStateReady"}),
            "authorizationStateReady",
        )

    def test_non_auth_event_is_ignored(self):
        self.assertIsNone(module.authorization_kind({"@type": "updateConnectionState"}))


if __name__ == "__main__":
    unittest.main()
