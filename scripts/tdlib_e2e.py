#!/usr/bin/env python3
"""Interactive, controlled TDLib test-DC delivery probe.

This tests official native TDLib and Telegram's test network, NOT the GUI.
It never logs Telegram API hashes, phone codes, passwords, or message contents.
Run sender and receiver with separate --data-dir roots and test accounts.
No Telegram or user credentials are required by GitHub Actions.
"""
from __future__ import annotations

import argparse
import base64
import ctypes
from datetime import datetime, timezone
import getpass
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import stat
import sys
import time

AUTH_STATE_PREFIX = "authorizationState"
DEFAULT_TIMEOUT = 180


def safe_state_root(root: Path, production: bool) -> Path:
    # Path.resolve() also catches symlinked ancestors, not just root itself.
    if not root.is_absolute() or root != root.resolve(strict=False):
        raise ValueError("Use an absolute canonical non-symlink state directory")
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    chosen = root / ("production-dc" if production else "test-dc")
    if chosen.is_symlink():
        raise ValueError("Refusing symbolic-link TDLib state directory")
    chosen.mkdir(parents=True, exist_ok=True, mode=0o700)
    if not root.is_dir() or not chosen.is_dir():
        raise ValueError("TDLib state root must be a private directory")
    if os.name != "nt":
        for folder in (root, chosen):
            if stat.S_IMODE(folder.stat().st_mode) & 0o077:
                raise ValueError("TDLib state directory must be owner-only (chmod 700)")
    return chosen


def database_key(root: Path, password: str) -> str:
    if len(password) < 12:
        raise ValueError("Local database passphrase must contain at least 12 characters")
    path = root / "e2e.salt"
    if path.is_symlink():
        raise ValueError("Refusing symlinked TDLib database salt")
    nofollow = getattr(os, "O_NOFOLLOW", 0)
    try:
        fd = os.open(path, os.O_RDONLY | nofollow)
        with os.fdopen(fd, "rb") as reader:
            info = os.fstat(reader.fileno())
            if not stat.S_ISREG(info.st_mode):
                raise ValueError("TDLib database salt is not a regular file")
            if os.name != "nt" and stat.S_IMODE(info.st_mode) & 0o077:
                raise ValueError("TDLib salt must be owner-only (chmod 600)")
            salt = reader.read(17)
    except FileNotFoundError:
        salt = secrets.token_bytes(16)
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | nofollow, 0o600)
        with os.fdopen(fd, "wb") as writer:
            writer.write(salt)
            writer.flush()
            os.fsync(writer.fileno())
    if len(salt) != 16:
        raise ValueError("Invalid local TDLib test salt")
    key = hashlib.scrypt(password.encode("utf-8"), salt=salt,
                         n=2**14, r=8, p=1, dklen=32, maxmem=64 * 1024 * 1024)
    return base64.b64encode(key).decode("ascii")


class NativeTDLib:
    def __init__(self, path: Path):
        if (not path.is_absolute() or not path.is_file()
                or path != path.resolve(strict=True)):
            raise ValueError("--library must be a canonical absolute non-symlink file path")
        lib = ctypes.CDLL(str(path))
        self.create = lib.td_json_client_create
        self.create.argtypes = []
        self.create.restype = ctypes.c_void_p
        self.send_fn = lib.td_json_client_send
        self.send_fn.argtypes = [ctypes.c_void_p, ctypes.c_char_p]
        self.send_fn.restype = None
        self.receive_fn = lib.td_json_client_receive
        self.receive_fn.argtypes = [ctypes.c_void_p, ctypes.c_double]
        self.receive_fn.restype = ctypes.c_char_p
        self.destroy_fn = lib.td_json_client_destroy
        self.destroy_fn.argtypes = [ctypes.c_void_p]
        self.destroy_fn.restype = None
        self.client = self.create()
        if not self.client:
            raise RuntimeError("Native TDLib client allocation failed")

    def send(self, kind: str, extra: str | None = None, **kwargs) -> None:
        message = {"@type": kind, **kwargs}
        if extra is not None:
            message["@extra"] = extra
        raw = json.dumps(message, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_fn(self.client, raw)

    def receive(self, timeout: float = 0.4) -> dict | None:
        raw = self.receive_fn(self.client, timeout)
        return json.loads(raw.decode("utf-8")) if raw else None

    def close(self):
        if self.client:
            self.destroy_fn(self.client)
            self.client = None


def auth_state(event: dict) -> str | None:
    if event.get("@type") == "updateAuthorizationState":
        return event.get("authorization_state", {}).get("@type")
    kind = event.get("@type", "")
    return kind if kind.startswith(AUTH_STATE_PREFIX) else None


def next_auth_action(state: str, *, api_id: int, api_hash: str, key: str,
                     root: Path, production: bool) -> tuple[str, dict] | None:
    if state == "authorizationStateWaitTdlibParameters":
        return "setTdlibParameters", {
            "use_test_dc": not production,
            "database_directory": str(root / "tdlib"),
            "files_directory": str(root / "files"),
            "database_encryption_key": key,
            "use_file_database": True,
            "use_chat_info_database": True,
            "use_message_database": True,
            "use_secret_chats": False,
            "api_id": api_id,
            "api_hash": api_hash,
            "system_language_code": "bg",
            "device_model": "dyrakDGram Controlled E2E Tester",
            "system_version": sys.platform,
            "application_version": "e2e-dev",
        }
    if state == "authorizationStateWaitPhoneNumber":
        return "setAuthenticationPhoneNumber", {"phone_number": input("Test-account phone number: ").strip()}
    if state == "authorizationStateWaitCode":
        return "checkAuthenticationCode", {"code": getpass.getpass("Telegram test login code: ")}
    if state == "authorizationStateWaitPassword":
        return "checkAuthenticationPassword", {"password": getpass.getpass("Telegram 2FA password: ")}
    if state == "authorizationStateWaitEmailAddress":
        return "setAuthenticationEmailAddress", {"email_address": input("Login email address: ").strip()}
    if state == "authorizationStateWaitEmailCode":
        return "checkAuthenticationEmailCode", {
            "code": {"@type": "emailAddressAuthenticationCode",
                     "code": getpass.getpass("Telegram email code: ")}
        }
    if state == "authorizationStateWaitRegistration":
        return "registerUser", {
            "first_name": input("First name for controlled test account: ").strip(),
            "last_name": input("Last name for controlled test account: ").strip(),
        }
    if state in ("authorizationStateLoggingOut", "authorizationStateClosing", "authorizationStateClosed"):
        raise RuntimeError("TDLib authorization session has closed")
    if state == "authorizationStateWaitPremiumPurchase":
        raise RuntimeError("Telegram requires an official Premium entitlement; unsupported test state")
    if state == "authorizationStateWaitOtherDeviceConfirmation":
        raise RuntimeError("This probe does not support QR/other-device confirmation")
    return None


def expected_text(marker: str) -> str:
    """A full fixed-format probe body, never a substring of unrelated chat text."""
    return "DyrakDGram controlled delivery check " + marker


def message_matches(event: dict, marker: str, *,
                    peer_user_id: int, started_at: int) -> bool:
    """Incoming candidate, still requiring private-chat identity verification."""
    if event.get("@type") != "updateNewMessage":
        return False
    message = event.get("message")
    if not isinstance(message, dict) or message.get("is_outgoing") is not False:
        return False
    sender = message.get("sender_id")
    if (not isinstance(sender, dict)
            or sender.get("@type") != "messageSenderUser"
            or sender.get("user_id") != peer_user_id):
        return False
    if (not isinstance(message.get("chat_id"), int)
            or isinstance(message["chat_id"], bool) or message["chat_id"] == 0
            or not isinstance(message.get("date"), int)
            or isinstance(message["date"], bool)
            or message["date"] < started_at - 30
            or message["date"] > int(time.time()) + 30):
        return False
    content = message.get("content")
    return (isinstance(content, dict)
            and content.get("@type") == "messageText"
            and isinstance(content.get("text"), dict)
            and content["text"].get("text") == expected_text(marker))


def send_ack_matches(event: dict, *, chat_id: int, marker: str,
                     pending_id: int | None = None) -> bool:
    """Only the exact outgoing message (and optional TDLib old ID) is proof."""
    if event.get("@type") != "updateMessageSendSucceeded":
        return False
    message = event.get("message")
    if not isinstance(message, dict) or message.get("is_outgoing") is not True:
        return False
    if (message.get("chat_id") != chat_id
            or not isinstance(message.get("id"), int)
            or isinstance(message["id"], bool) or message["id"] == 0):
        return False
    if pending_id is not None and event.get("old_message_id") != pending_id:
        return False
    content = message.get("content")
    return (isinstance(content, dict)
            and content.get("@type") == "messageText"
            and isinstance(content.get("text"), dict)
            and content["text"].get("text") == expected_text(marker))


def private_chat_matches(event: dict, chat_id: int, peer_user_id: int) -> bool:
    """Confirm the received probe belongs to an official one-to-one cloud chat."""
    chat_type = event.get("type")
    return (event.get("@type") == "chat"
            and event.get("id") == chat_id
            and isinstance(chat_type, dict)
            and chat_type.get("@type") == "chatTypePrivate"
            and chat_type.get("user_id") == peer_user_id)


def run(args) -> dict:
    library = Path(args.library)
    if (not library.is_absolute() or not library.is_file()
            or library != library.resolve(strict=True)):
        raise ValueError("Official TDLib path must be an absolute canonical regular file")
    expected_hash = args.library_sha256
    if (not isinstance(expected_hash, str) or len(expected_hash) != 64
            or any(ch not in "0123456789abcdefABCDEF" for ch in expected_hash)):
        raise ValueError("A pinned verified official TDLib --library-sha256 is required")
    digest = hashlib.sha256()
    with library.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    lib_digest = digest.hexdigest()
    if not hmac.compare_digest(lib_digest, expected_hash.lower()):
        raise ValueError("Native TDLib SHA-256 mismatches trusted pinned digest")
    root = safe_state_root(Path(args.data_dir), args.production)
    passphrase = getpass.getpass("Local TEST database passphrase (not stored): ")
    key = database_key(root, passphrase)
    del passphrase
    api_id = args.api_id or int(input("Telegram API ID (my.telegram.org): ").strip())
    if api_id <= 0:
        raise ValueError("A positive API ID is required")
    api_hash = getpass.getpass("Telegram API hash (not logged): ").strip()
    if len(api_hash) != 32 or not all(ch in "0123456789abcdefABCDEF" for ch in api_hash):
        raise ValueError("API hash must contain 32 hexadecimal characters")
    client = NativeTDLib(library)
    started = time.monotonic()
    result = {
        "mode": args.mode, "test_dc": not args.production,
        "tdlib_sha256": lib_digest, "auth_ready": False,
        "message_send_succeeded": False, "message_received": False,
        "completed_utc": None, "elapsed_seconds": None,
    }
    ready = False
    chat_id = None
    sending = False
    my_id = None
    pending_send_id = None
    early_send_success: list[dict] = []
    receive_candidate_chat_id = None
    receiver_ready_at = None
    try:
        client.send("getAuthorizationState", extra="probe-auth")
        deadline = time.monotonic() + args.timeout
        last_auth_state = None
        while time.monotonic() < deadline:
            event = client.receive(0.25)
            if event is None:
                continue
            state = auth_state(event)
            if state and state != last_auth_state:
                last_auth_state = state
                print("TDLib authorization state:", state)
                if state == "authorizationStateReady":
                    result["auth_ready"] = True
                    ready = True
                    receiver_ready_at = int(time.time())
                    client.send("getMe", extra="probe-get-me")
                    continue
                action = next_auth_action(state, api_id=api_id, api_hash=api_hash,
                                          key=key, root=root, production=args.production)
                if action:
                    client.send(action[0], extra="probe-auth-action", **action[1])
                continue
            if event.get("@type") == "error":
                # Do not include Telegram's raw error text or sent plaintext.
                code = event.get("code")
                code = code if isinstance(code, int) and not isinstance(code, bool) else -1
                raise RuntimeError(f"TDLib returned an error (numeric code: {code})")
            if ready and event.get("@extra") == "probe-get-me" and event.get("@type") == "user":
                my_id = event.get("id")
                if (not isinstance(my_id, int) or isinstance(my_id, bool)
                        or my_id <= 0 or my_id == args.peer_user_id):
                    raise ValueError("Expected two distinct authorized Telegram accounts")
                print("Controlled account's Telegram user ID:", my_id)
                if args.mode == "identify":
                    # Intentionally no E2E success flag in identity-only mode.
                    break
                if args.mode == "send":
                    client.send("createPrivateChat", extra="probe-private-chat",
                                user_id=args.peer_user_id, force=True)
                elif args.mode == "receive":
                    print("Receiver is now listening for the marker. Do not close this terminal.")
                continue
            if args.mode == "send" and event.get("@extra") == "probe-private-chat" and event.get("@type") == "chat":
                chat_id = event.get("id")
                if not isinstance(chat_id, int) or chat_id == 0:
                    raise RuntimeError("TDLib did not return a valid chat ID")
                client.send("sendMessage", extra="probe-send",
                            chat_id=chat_id, input_message_content={
                                "@type": "inputMessageText",
                                "text": {"@type": "formattedText",
                                         "text": expected_text(args.marker),
                                         "entities": []}})
                sending = True
                continue
            if (args.mode == "send" and sending
                    and event.get("@extra") == "probe-send"):
                # The reply carries the pending message's ID, which must
                # match updateMessageSendSucceeded.old_message_id. An early
                # update is buffered until the matching request response.
                message = event if event.get("@type") == "message" else None
                if (not isinstance(message, dict)
                        or message.get("chat_id") != chat_id
                        or message.get("is_outgoing") is not True
                        or not isinstance(message.get("id"), int)
                        or isinstance(message["id"], bool) or message["id"] == 0
                        or message.get("content", {}).get("@type") != "messageText"
                        or message["content"].get("text", {}).get("text")
                           != expected_text(args.marker)):
                    raise RuntimeError("TDLib did not acknowledge the expected outgoing probe")
                pending_send_id = message["id"]
                if any(send_ack_matches(item, chat_id=chat_id,
                                        marker=args.marker, pending_id=pending_send_id)
                       for item in early_send_success):
                    result["message_send_succeeded"] = True
                    break
                early_send_success.clear()
                continue
            if args.mode == "send" and sending and event.get("@type") == "updateMessageSendSucceeded":
                if pending_send_id is None:
                    if send_ack_matches(event, chat_id=chat_id, marker=args.marker):
                        if len(early_send_success) >= 4:
                            raise RuntimeError("Too many unmatched TDLib send acknowledgments")
                        early_send_success.append(event)
                elif send_ack_matches(event, chat_id=chat_id,
                                      marker=args.marker, pending_id=pending_send_id):
                    result["message_send_succeeded"] = True
                    break
                continue
            if args.mode == "send" and sending and event.get("@type") == "updateMessageSendFailed":
                if pending_send_id is not None and event.get("old_message_id") == pending_send_id:
                    raise RuntimeError("TDLib reported controlled message-send failure")
                continue
            if (args.mode == "receive" and my_id
                    and receive_candidate_chat_id is None
                    and message_matches(event, args.marker,
                                        peer_user_id=args.peer_user_id,
                                        started_at=receiver_ready_at)):
                # A sender ID and exact nonce still aren't proof of a
                # one-to-one chat; verify the chat via official TDLib.
                receive_candidate_chat_id = event["message"]["chat_id"]
                client.send("getChat", extra="probe-verify-private",
                            chat_id=receive_candidate_chat_id)
                continue
            if (args.mode == "receive" and receive_candidate_chat_id is not None
                    and event.get("@extra") == "probe-verify-private"
                    and event.get("@type") == "chat"):
                if not private_chat_matches(event, receive_candidate_chat_id,
                                            args.peer_user_id):
                    raise RuntimeError("Unexpected chat identity in received E2E probe")
                result["message_received"] = True
                break
        else:
            raise TimeoutError("TDLib delivery probe timed out; no success is recorded")
    finally:
        client.close()
    result["completed_utc"] = datetime.now(timezone.utc).isoformat()
    result["elapsed_seconds"] = round(time.monotonic() - started, 2)
    if args.mode in ("send", "receive"):
        # Pairable yet redacted fingerprints: no numeric Telegram IDs, raw
        # marker, local profile path, chat ID or message text in evidence.
        # The random per-run marker is an HMAC key; fingerprints from other
        # test runs cannot be linked without knowing that private marker.
        if not isinstance(my_id, int) or isinstance(my_id, bool) or my_id <= 0:
            raise RuntimeError("TDLib did not confirm a distinct account identity")
        def fingerprint(label: str, value: str) -> str:
            return hmac.new(args.marker.encode("utf-8"),
                            (label + ":" + value).encode("utf-8"),
                            hashlib.sha256).hexdigest()
        result.update({
            "evidence_schema_version": 2,
            "evidence_kind": "headless_native_tdlib_probe",
            "account_fingerprint": fingerprint("account", str(my_id)),
            "peer_fingerprint": fingerprint("account", str(args.peer_user_id)),
            "state_directory_fingerprint": fingerprint("state", str(root)),
            "marker_sha256": hashlib.sha256(args.marker.encode("utf-8")).hexdigest(),
        })
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description="Human-controlled official TDLib test-server identity and send/receive probe")
    parser.add_argument("--library", required=True, help="Absolute path to verified official native TDLib")
    parser.add_argument("--library-sha256", required=True, help="Trusted, independently verified official TDLib SHA-256")
    parser.add_argument("--data-dir", required=True, help="Absolute *unique* state root for this test account")
    parser.add_argument("--api-id", type=int, default=0, help="Public API ID; API hash is always prompted")
    parser.add_argument("--mode", choices=["identify", "send", "receive"], required=True)
    parser.add_argument("--peer-user-id", type=int, default=0,
                        help="The OTHER controlled account's numeric user ID (send/receive)")
    parser.add_argument("--marker", default="", help="DGTEST- plus 16-32 random hexadecimal characters (send/receive)")
    parser.add_argument("--timeout", type=int, default=DEFAULT_TIMEOUT)
    parser.add_argument("--production", action="store_true",
                        help="Explicitly use production Telegram, never enabled by default")
    parser.add_argument("--evidence", help="Optional output JSON path; no credentials or message contents included")
    args = parser.parse_args()
    import re
    if args.mode != "identify":
        if not re.fullmatch(r"DGTEST-[A-Fa-f0-9]{16,32}", args.marker):
            parser.error("Use DGTEST- followed by 16-32 randomly generated hexadecimal characters")
        if args.peer_user_id <= 0:
            parser.error("Both sender and receiver require the OTHER account's --peer-user-id")
    elif args.marker or args.peer_user_id:
        parser.error("Identity-only mode takes neither --marker nor --peer-user-id")
    if args.timeout < 30 or args.timeout > 900:
        parser.error("Timeout must be between 30 and 900 seconds")
    if args.production:
        print("WARNING: production DC explicitly selected; prefer test DC for validation.")
    else:
        print("Using Telegram isolated TEST data centers.")
    try:
        outcome = run(args)
    except (OSError, ValueError, RuntimeError, TimeoutError, KeyError) as err:
        print("PROBE FAILED:", type(err).__name__, str(err), file=sys.stderr)
        return 1
    prefix = "IDENTITY ONLY (not E2E):" if args.mode == "identify" else "PROBE PASS:"
    print(prefix, outcome["mode"], json.dumps(outcome, sort_keys=True))
    if args.evidence:
        path = Path(args.evidence)
        if not path.is_absolute() or path.is_symlink():
            print("Evidence output must be an absolute regular path, not a symlink", file=sys.stderr)
            return 2
        out = {**outcome}
        # The successful headless delivery modes already return the redacted
        # marker fingerprint. Identity-only mode cannot claim E2E delivery.
        fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as writer:
            json.dump(out, writer, indent=2, ensure_ascii=False)
            writer.write("\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
