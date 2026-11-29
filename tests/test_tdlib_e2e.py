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

    def test_incoming_probe_requires_correct_sender_exact_body_and_fresh_timestamp(self):
        from copy import deepcopy
        from time import time
        marker = "DGTEST-0123456789abcdef"
        started = int(time())
        valid = {
            "@type": "updateNewMessage",
            "message": {
                "chat_id": 555, "date": started, "is_outgoing": False,
                "sender_id": {"@type": "messageSenderUser", "user_id": 555},
                "content": {"@type": "messageText", "text": {
                    "text": probe.expected_text(marker)}}
            }
        }
        check = lambda event: probe.message_matches(
            event, marker, peer_user_id=555, started_at=started)
        self.assertTrue(check(valid))
        for path, wrong in [
            (("message", "is_outgoing"), True),
            (("message", "date"), started - 60),
            (("message", "chat_id"), 0),
            (("message", "sender_id", "user_id"), 999),
            (("message", "sender_id", "@type"), "messageSenderChat"),
            (("message", "content", "@type"), "messageDocument"),
            (("message", "content", "text", "text"), "spam: " + probe.expected_text(marker)),
            (("message", "content", "text", "text"), probe.expected_text(marker) + " extra"),
        ]:
            altered = deepcopy(valid)
            item = altered
            for part in path[:-1]:
                item = item[part]
            item[path[-1]] = wrong
            self.assertFalse(check(altered), f"Accepted wrong {path}")
        self.assertFalse(probe.message_matches(
            valid, "DGTEST-deadbeefdeadbeef", peer_user_id=555, started_at=started))
        self.assertFalse(probe.private_chat_matches({
            "@type": "chat", "id": 555,
            "type": {"@type": "chatTypeBasicGroup", "basic_group_id": 7}
        }, 555, 555), "group chat cannot prove private-account delivery")
        self.assertTrue(probe.private_chat_matches({
            "@type": "chat", "id": 555,
            "type": {"@type": "chatTypePrivate", "user_id": 555}
        }, 555, 555))

    def test_outgoing_success_requires_exact_message_and_matched_pending_id(self):
        marker = "DGTEST-0123456789abcdef"
        valid = {
            "@type": "updateMessageSendSucceeded",
            "old_message_id": -42,
            "message": {
                "id": 42, "chat_id": 777, "is_outgoing": True,
                "content": {"@type": "messageText", "text": {
                    "text": probe.expected_text(marker)}}
            }
        }
        from copy import deepcopy
        check = lambda event: probe.send_ack_matches(
            event, chat_id=777, marker=marker, pending_id=-42)
        self.assertTrue(check(valid))
        for field, wrong in [
            ("old_message_id", -43),
            ("@type", "updateNewMessage"),
        ]:
            altered = deepcopy(valid)
            altered[field] = wrong
            self.assertFalse(check(altered))
        for field, wrong in [
            ("chat_id", 778), ("is_outgoing", False), ("id", 0),
        ]:
            altered = deepcopy(valid)
            altered["message"][field] = wrong
            self.assertFalse(check(altered))
        altered = deepcopy(valid)
        altered["message"]["content"]["text"]["text"] += " spoof"
        self.assertFalse(check(altered))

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
