"""Network-free checks for the user-run native Telegram test-DC probe."""
import importlib.util
import tempfile
import unittest
from pathlib import Path


source = Path(__file__).resolve().parent.parent / "scripts" / "tdlib_e2e.py"
spec = importlib.util.spec_from_file_location("tdlib_e2e", source)
probe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(probe)


class TDLIBE2ETests(unittest.TestCase):
    def test_auth_update_is_parsed_without_exposing_login_secrets(self):
        self.assertEqual(probe.auth_state({
            "@type": "updateAuthorizationState",
            "authorization_state": {"@type": "authorizationStateWaitPhoneNumber"}
        }), "authorizationStateWaitPhoneNumber")
        self.assertIsNone(probe.auth_state({"@type": "updateConnectionState"}))

    def test_datacenters_are_strictly_separated(self):
        with tempfile.TemporaryDirectory() as temp:
            base = Path(temp).resolve()
            test = probe.safe_state_root(base, False)
            production = probe.safe_state_root(base, True)
            self.assertNotEqual(test, production)
            self.assertEqual(test.name, "test-dc")
            self.assertEqual(production.name, "production-dc")
            self.assertTrue(test.is_dir())
            self.assertTrue(production.is_dir())

    def test_database_encryption_key_stable_and_salted(self):
        with tempfile.TemporaryDirectory() as temp:
            root = probe.safe_state_root(Path(temp).resolve(), False)
            first = probe.database_key(root, "local-test-passphrase-123")
            second = probe.database_key(root, "local-test-passphrase-123")
            third = probe.database_key(root, "different-local-passphrase")
            self.assertEqual(first, second)
            self.assertNotEqual(first, third)
            self.assertEqual(len((root / "e2e.salt").read_bytes()), 16)
            self.assertNotIn("passphrase", (root / "e2e.salt").read_bytes().decode("latin-1"))

    def test_only_incoming_text_with_correct_marker_proves_receipt(self):
        marker = "DGTEST-test-nonce-abc"
        valid = {
            "@type": "updateNewMessage",
            "message": {
                "is_outgoing": False,
                "content": {"@type": "messageText", "text": {"text": "Controlled " + marker}}
            }
        }
        self.assertTrue(probe.message_matches(valid, marker))
        self.assertFalse(probe.message_matches(valid, "DGTEST-other"))
        valid["message"]["is_outgoing"] = True
        self.assertFalse(probe.message_matches(valid, marker))
        valid["message"]["is_outgoing"] = False
        valid["message"]["content"]["@type"] = "messageDocument"
        self.assertFalse(probe.message_matches(valid, marker))

    def test_default_parameters_use_test_dc_and_no_secret_chats_claim(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp).resolve()
            response = probe.next_auth_action(
                "authorizationStateWaitTdlibParameters",
                api_id=123, api_hash="a" * 32, key="base64-key",
                root=root, production=False
            )
            self.assertEqual(response[0], "setTdlibParameters")
            self.assertTrue(response[1]["use_test_dc"])
            self.assertFalse(response[1]["use_secret_chats"])
            self.assertEqual(response[1]["database_directory"], str(root / "tdlib"))
            self.assertEqual(response[1]["files_directory"], str(root / "files"))
            production = probe.next_auth_action(
                "authorizationStateWaitTdlibParameters",
                api_id=123, api_hash="a" * 32, key="base64-key",
                root=root, production=True
            )
            self.assertFalse(production[1]["use_test_dc"])

    def test_ready_auth_state_does_not_prompt_again(self):
        with tempfile.TemporaryDirectory() as temp:
            result = probe.next_auth_action(
                "authorizationStateReady", api_id=123, api_hash="b"*32,
                key="fake", root=Path(temp), production=False)
            self.assertIsNone(result)


if __name__ == "__main__":
    unittest.main()
