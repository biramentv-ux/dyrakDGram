# Multi-method Telegram authorization in dyrakDGram

**Source UI increment, not a verified live Telegram account sign-in.** The welcome screen now distinguishes three user-facing routes:

1. **Phone number:** configure your own Telegram application API ID/hash, enter a phone number in international format, and accept whichever verification method Telegram returns (Telegram message, SMS when actually offered, email code or 2FA).
2. **QR sign-in from another authorized device:** choose the QR route up front, configure the application ID/hash, then wait for official TDLib `authorizationStateWaitPhoneNumber`. Only at that exact state does the app request `requestQrCodeAuthentication(other_user_ids:[])` automatically, renders the Telegram-provided `tg://login?token=...` QR locally with the pinned generator, and wipes pixels on state changes. If no QR renderer is bundled, the choice is hidden. A second device is required to scan it; an iPhone cannot normally scan its own screen.
3. **Open official Telegram Web:** opens `https://web.telegram.org/a/` in another tab with `noopener noreferrer`. This is a **separate official app**, not a shared session in dyrakDGram, and it is the only offered path that doesn't ask for dyrakDGram developer credentials.

**Important**: App API credentials are a TDLib `setTdlibParameters` requirement, not an authorization method. There is no supported passwordless, QR-only or phone-only TDLib login *without* API ID/hash initialization. Do not publish somebody else's app credentials or disguise Telegram Login Widget/OIDC as access to chats. Telegram passkeys may be available in newer official TDLib versions, but are **not** advertised as working in pinned `tdweb@1.8.0`; enabling them needs a separate audited upgrade and real-device tests. No automatic SMS guarantee.

## Browser deployment status

The GitHub Pages URL depicted in the iPhone screenshot showed the desktop-style API setup and local database passphrase hint, which does **not** prove TDWeb/WASM started. The browser build must include `tdweb.js`, worker/WASM assets, `browser_bootstrap.js` and local QR generator. The existing Pages domain is not modified by this PR. Review CI and actual iPhone Safari public-origin boot first. Do not import a Telegram native session from external Web/Telegram clients or store login tokens in browser storage.

## Tests

```sh
node --test web/app/app.test.mjs tests/qr_login.test.mjs tests/browser_runtime.test.mjs tests/browser_build.test.mjs
python3 scripts/generate_i18n.py --check
python3 -m unittest discover -s tests -p test_i18n.py
npm install --prefix web/browser --ignore-scripts --no-audit --no-fund
node scripts/build_browser.mjs
```

A green source/mock CI result does not imply live account login. Require real test accounts, QR expiry/approval, phone/code/2FA, session revocation and iPhone Safari checks before production.
