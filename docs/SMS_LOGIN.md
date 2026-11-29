# Telegram phone / SMS verification in dyrakDGram

## Scope and security

dyrakDGram supports **official Telegram TDLib phone-number login** in desktop and
browser. The existing QR login remains an independent, user-selected option.
The Telegram service, **not this client**, decides whether a one-time code is
delivered by SMS, Telegram in-app message, phone call or another supported
method. Third-party clients cannot force SMS delivery. See:

- https://core.telegram.org/api/auth
- https://core.telegram.org/tdlib/docs/classtd_1_1td__api_1_1authentication_code_info.html
- https://core.telegram.org/tdlib/docs/classtd_1_1td__api_1_1resend_authentication_code.html

## User journey

1. Open dyrakDGram via an authorized HTTPS browser client or native TDLib app
   and configure your own Telegram `api_id` and `api_hash` locally.
2. In the `authorizationStateWaitPhoneNumber` screen, enter an E.164 number
   like `+359888123456` and submit `setAuthenticationPhoneNumber`.
3. Telegram responds with `authorizationStateWaitCode.code_info`. The client
   displays the **actual** delivered channel and a one-time-code field.
4. Enter the code received **from Telegram**; the app forwards it via
   `checkAuthenticationCode`. No code is written to a log or saved to a
   separate application database by the UI.
5. If Telegram provides `code_info.next_type`, a resend button shows the
   *next channel*. It remains disabled until `code_info.timeout` expires.
   It uses the official `resendAuthenticationCode` with a null `reason`,
   never a forced SMS option, and blocks duplicate clicks until new
   authorization state arrives. Telegram can still reject the request.
6. If Telegram asks for two-step password, email verification or registration,
   those existing TDLib states continue normally.

The web TDWeb adapter independently enforces authorization state, timeout,
next_type, single-flight resend and exact allowed request fields. Native Rust
IPC whitelists the official resend method and rejects additional fields,
while native TDLib remains the authoritative gate for server policy.

## Acceptance / limitations

- Mocked TDLib tests cover SMS, in-app code, future SMS fallback, no fallback,
  timeout, invalid codes, duplicate resends, state changes and logout cleanup.
- Browser static/Chromium, Rust, locale and mobile source CI must pass.
- **Real-account delivery is NOT verified solely by tests.** Test in a
  controlled environment with two consenting Telegram accounts, real phones
  and E2E approval. Include SMS not offered, blocked numbers, flood waits,
  expired/incorrect codes, recovery, 2FA, active session revocation, and
  changing delivery channels. Never put real OTPs in CI or screenshots.
- A working QR flow does not prove SMS is available, and a package build
  does not prove a real Telegram server login.
