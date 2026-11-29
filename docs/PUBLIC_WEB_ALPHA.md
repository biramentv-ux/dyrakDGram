# Public browser alpha: isolated Vercel hosting

**Status:** isolated public developer alpha. This is **not** a production-certified
Telegram client; no successful Telegram login with a real account or physical
iPhone/Safari end-to-end acceptance is claimed.

## Deployment topology

The official GitHub source stays in `biramentv-ux/dyrakDGram`, branch `main`.
The public browser test site is a **separate Vercel project**:
`dyrakdgram-web-alpha` under the repository owner's own Vercel team.
Its Vercel-provided `.vercel.app` domain does not require a user-managed DNS
change. In particular, **do not edit `CNAME` (`dyrakarmy.eu`) or run the
existing manual `publish-browser.yml` workflow**, which explicitly replaces
the existing GitHub Pages website.

`vercel.json` provides a build from exactly the source repository:
`npm install --prefix web/browser --ignore-scripts --no-audit --no-fund`,
run public security, unit and translation tests, then
`node scripts/build_browser.mjs`. Only **`web/browser-dist/`** is published.
The distribution must contain `tdweb.js`, its hashed worker, the actual
WebAssembly binaries, app UI, signed-WASM UI and translation bundles. No
GitHub repository, source-private files, native binaries or Node backend
are deployed alongside it. The project runs entirely in each visitor's
browser, with no dyrakDGram-managed Telegram credential backend.

## Acceptance checks

- [ ] Unique public HTTPS Vercel URL (not the GitHub Pages custom domain).
- [ ] HTTP 200 for `/`, HTML references to `tdweb.js` and
      `browser_bootstrap.js`; HTML is **not** the desktop Tauri entry point.
- [ ] Worker JS, TDWeb WASM and language bundles load with valid content types.
- [ ] Security headers applied: CSP (only same-origin app code / Telegram
      transport), no framing, no referrer, no MIME sniffing, camera/mic off.
- [ ] Actual browser TDWeb worker reaches the authorization setup without
      a live Telegram account. No API credentials in CI.
- [ ] Native user-driven sign-in, chat sending and logout tested separately
      with a dedicated test account before calling this production ready.
- [ ] Verify Safari/iPhone, Firefox, mobile interactions, browser storage
      disposal and Telegram session revocation on real devices.

## Public tester safety notice

A test deployment is **not** a validated messaging application. The code
currently uses TDWeb `1.8.0`, a dated upstream dependency that requires
additional security and privacy review. Real-account sign-in is not guaranteed.
Prefer a disposable, dedicated **Telegram test account and test DC** until
real-world authorization tests and code audit have been completed. Do not log in
from a shared browser or install untrusted WASM add-ons.

Every tester needs a personally obtained `api_id` and `api_hash` from
[my.telegram.org](https://my.telegram.org); no credentials are bundled,
logged on a dyrakDGram backend or supplied by the hosting service.
Telegram's own infrastructure still receives Telegram authentication
traffic and data as usual. Browser storage and cached workers remain part of
the browser's threat model; don't mistake `useDatabase:false` for full
system-level data erasure. Revoke sessions through the official Telegram
device/session controls after testing, and clear this website's browser
storage on shared machines.

Signed WASM text plug-ins are optional, require explicit publisher trust and
per-version grant, and do not automatically send messages. Features requiring
native Tauri APIs, local file attachments and guaranteed encrypted secret
chats are outside the browser's supported release claims.

## Never replace the GitHub Pages website by accident

The existing `.github/workflows/publish-browser.yml` is deliberately
**not invoked** during this deployment. It requires an explicit owner
confirmation precisely because the repo includes `CNAME` for
`dyrakarmy.eu`. All new browser releases are isolated under Vercel unless
a future documented migration explicitly changes that decision.
