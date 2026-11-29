# ⭐ Stars Payment Security Lab (built-in, offline-only plugin)

**Status:** First-party executable application feature with isolated simulated payment state, interactive desktop and Flutter UI, and shared deterministic test vectors. **Not a Telegram payment bypass, not an executable third-party plugin, and NOT a production-certified mobile release.**

## Open it
- Desktop: click **⭐ Stars Lab** in the top bar. The panel is usable before a Telegram login.
- Android/iPhone Flutter source: tap the **Stars icon** in the top bar, or **Плъгини → ⭐ Stars Payment Security Lab** after login. Native TDLib binaries are still required for the ordinary messenger, but this lab never invokes TDLib.
- No API ID, bot token, chat ID, payment credentials, Stars balance or internet connection are required.

## What actually runs
The app starts an isolated in-memory order `lab-order-001`, currency `XTR`, a fixed fictitious 30 Stars amount, and a state machine. Press buttons in this order: `pre_checkout_query`, then `Локален резултат`; the test order **must stay locked**. Press `successful_payment (тест)`; only the isolated test order is marked fulfilled, **once**. Wrong amount, wrong order, cancellation, replay and receipt-before-checkout do not release the simulated goods. Reset discards all state.

The shared scenario spec in `shared/plugins/stars_lab_vectors.json` is tested by both the desktop JavaScript engine and mobile Dart engine. The desktop UI is exercised with mocked native IPC; Flutter runs model and UI tests. **Passing CI never proves behavior on a physical phone.**

**Trust boundary:** This lab has **no** Telegram API / TDLib request handler, no MTProto transport, no bot webhooks, no background job, no network import, no real Stars mutation, no external payment interception and no on-disk plugin privileges. It is built-in reviewed source code, not an imported executable. Its internal `successful_payment` is labeled *synthetic* and cannot be accepted by a real merchant.

## Security invariant
Telegram explicitly warns merchants: receiving or answering a `pre_checkout_query` is **not payment**. Merchant bots should only deliver purchased digital goods after their own genuine `successful_payment` Bot API update, validate currency `XTR`, amount and invoice payload against an immutable server-side order, store the Telegram payment charge ID, and ensure delivery is idempotent.

Official documentation: https://core.telegram.org/bots/payments-stars

This lab is not a security penetration test of third-party bots. Do not point it at third-party sellers; it has no such capability. It does not replace independent review of the seller's payment backend.

## How to verify
```sh
node --check web/app/stars_lab.js
node --test tests/stars_lab.test.mjs web/app/app.test.mjs
cd mobile
flutter test test/stars_payment_security_lab_test.dart
flutter test --coverage
```

## Scope accounting
This is an additional safety and developer QA tool. It **does not** mark any of the archived `MK_FuckPaymentsPlugin`, `FakePaymentInterceptorPlugin`, `UnlockStarsContentPlugin` or `LocalTelegramPremiumPlugin` as integrated. Their historical promises remain blocked; no fake Telegram server entitlement or seller bot payment can be produced locally.
