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

    def test_state_root_refuses_symlinked_ancestor_and_insecure_permissions(self):
        import os
        with tempfile.TemporaryDirectory() as temp:
            base = Path(temp).resolve()
            protected = base / "protected"
            protected.mkdir(mode=0o700)
            alias = base / "alias"
            try:
                alias.symlink_to(protected, target_is_directory=True)
            except (OSError, NotImplementedError):
                pass
            else:
                with self.assertRaises(ValueError):
                    probe.safe_state_root(alias / "nested", False)
            if os.name != "nt":
                insecure = base / "insecure"
                insecure.mkdir()
                insecure.chmod(0o755)
                with self.assertRaisesRegex(ValueError, "owner-only"):
                    probe.safe_state_root(insecure, False)

    def test_database_salt_refuses_symlink_and_excessive_posix_permissions(self):
        import os
        with tempfile.TemporaryDirectory() as temp:
            base = Path(temp).resolve()
            root = probe.safe_state_root(base, False)
            salt = root / "e2e.salt"
            external = base / "not-a-salt"
            external.write_bytes(b"z" * 16)
            try:
                salt.symlink_to(external)
            except (OSError, NotImplementedError):
                pass
            else:
                with self.assertRaises(ValueError):
                    probe.database_key(root, "valid-test-passphrase")
                salt.unlink()
            salt.write_bytes(b"z" * 16)
            if os.name != "nt":
                salt.chmod(0o644)
                with self.assertRaisesRegex(ValueError, "owner-only"):
                    probe.database_key(root, "valid-test-passphrase")
                salt.chmod(0o600)
            self.assertEqual(
                len(probe.database_key(root, "valid-test-passphrase")), 44)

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

    def test_headless_sender_ack_out_of_order_and_receiver_private_chat(self):
        """Network-free fake only: validates correlation, never proves Telegram live E2E."""
        from types import SimpleNamespace
        from unittest.mock import patch
        from time import time
        import hashlib

        marker = "DGTEST-0123456789abcdef"
        expected = probe.expected_text(marker)

        class SimulatedTDLib:
            def __init__(self, mode, private=True):
                self.mode = mode
                self.private = private
                self.events = []
                self.requests = []
                self.closed = False

            def send(self, method, extra=None, **kwargs):
                self.requests.append(method)
                if method == "getAuthorizationState":
                    self.events.append({"@type": "updateAuthorizationState",
                        "authorization_state": {"@type": "authorizationStateReady"}})
                elif method == "getMe":
                    uid = 111 if self.mode in ("send", "identify") else 222
                    self.events.append({"@type": "user", "@extra": extra, "id": uid})
                    if self.mode == "receive":
                        self.events.append({"@type": "updateNewMessage", "message": {
                            "date": int(time()), "chat_id": 111, "is_outgoing": False,
                            "sender_id": {"@type": "messageSenderUser", "user_id": 111},
                            "content": {"@type": "messageText", "text": {"text": expected}}
                        }})
                elif method == "createPrivateChat":
                    self.events.append({"@type": "chat", "@extra": extra, "id": 777})
                elif method == "sendMessage":
                    # TDLib may deliver an update before the send request reply.
                    self.events.append({"@type": "updateMessageSendSucceeded",
                        "old_message_id": -99,
                        "message": {"id": 900, "chat_id": 777, "is_outgoing": True,
                            "content": {"@type": "messageText", "text": {"text": expected}}}})
                    self.events.append({"@type": "updateMessageSendSucceeded",
                        "old_message_id": -44,
                        "message": {"id": 901, "chat_id": 777, "is_outgoing": True,
                            "content": {"@type": "messageText", "text": {"text": expected}}}})
                    self.events.append({"@type": "message", "@extra": extra,
                        "id": -44, "chat_id": 777, "is_outgoing": True,
                        "content": {"@type": "messageText", "text": {"text": expected}}})
                elif method == "getChat":
                    self.events.append({"@type": "chat", "@extra": extra,
                        "id": kwargs["chat_id"],
                        "type": {"@type": "chatTypePrivate" if self.private else "chatTypeBasicGroup",
                                 "user_id": 111}})

            def receive(self, timeout=0.25):
                if not self.events:
                    raise RuntimeError("No more simulated events: no evidence of delivery")
                return self.events.pop(0)

            def close(self):
                self.closed = True

        with tempfile.TemporaryDirectory() as temp:
            # macOS /var and Windows temp directories can resolve through aliases.
            # The production probe requires canonical paths, so fixture must too.
            library = Path(temp).resolve() / "tdjson-test-fixture.bin"
            library.write_bytes(b"synthetic stub: NEVER load this as real tdjson")
            pinned = hashlib.sha256(library.read_bytes()).hexdigest()
            observed = {}
            for mode, peer, expected_result in [
                ("send", 222, "message_send_succeeded"),
                ("receive", 111, "message_received"),
                ("identify", 0, "auth_ready"),
            ]:
                client = SimulatedTDLib(mode)
                args = SimpleNamespace(data_dir=str(Path(temp).resolve() / mode),
                    library=str(library), library_sha256=pinned,
                    production=False, api_id=123,
                    marker=marker if mode != "identify" else "",
                    mode=mode, peer_user_id=peer, timeout=30)
                with (patch.object(probe, "NativeTDLib", return_value=client),
                      patch.object(probe.getpass, "getpass",
                                   side_effect=["e2e-local-passphrase", "a" * 32])):
                    result = probe.run(args)
                observed[mode] = result
                self.assertTrue(result[expected_result])
                self.assertTrue(client.closed)
                self.assertNotIn("message", result)
                self.assertNotIn("chat_id", result)
                self.assertNotIn("phone", result)
                if mode == "identify":
                    self.assertFalse(result["message_received"])
                    self.assertFalse(result["message_send_succeeded"])
            # This is a simulated protocol run, not network proof. Ensure
            # the real probe code itself emits pairable, redacted HMAC IDs.
            self.assertEqual(observed["send"]["account_fingerprint"],
                             observed["receive"]["peer_fingerprint"])
            self.assertEqual(observed["receive"]["account_fingerprint"],
                             observed["send"]["peer_fingerprint"])
            self.assertEqual(observed["send"]["marker_sha256"],
                             observed["receive"]["marker_sha256"])
            self.assertNotEqual(observed["send"]["state_directory_fingerprint"],
                                observed["receive"]["state_directory_fingerprint"])
            self.assertNotIn("account_fingerprint", observed["identify"])
            self.assertEqual(observed["send"]["evidence_schema_version"], 2)
            self.assertEqual(observed["receive"]["evidence_schema_version"], 2)
            client = SimulatedTDLib("receive", private=False)
            args = SimpleNamespace(data_dir=str(Path(temp).resolve() / "reject"),
                library=str(library), library_sha256=pinned,
                production=False, api_id=123,
                marker=marker, mode="receive", peer_user_id=111, timeout=30)
            with (patch.object(probe, "NativeTDLib", return_value=client),
                  patch.object(probe.getpass, "getpass",
                               side_effect=["e2e-local-passphrase", "a" * 32])):
                with self.assertRaisesRegex(RuntimeError, "Unexpected chat identity"):
                    probe.run(args)
            self.assertTrue(client.closed)

    def test_wrong_native_library_digest_fails_before_state_or_credentials(self):
        from types import SimpleNamespace
        with tempfile.TemporaryDirectory() as temp:
            base = Path(temp).resolve()
            binary = base / "untrusted.bin"
            binary.write_bytes(b"not actually TDLib")
            args = SimpleNamespace(
                library=str(binary), library_sha256="0" * 64,
                data_dir=str(base / "uncreated"), production=False,
            )
            with self.assertRaisesRegex(ValueError, "mismatches"):
                probe.run(args)
            self.assertFalse((base / "uncreated").exists())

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
