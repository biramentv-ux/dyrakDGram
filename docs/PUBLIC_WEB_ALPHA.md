# Public browser alpha: isolated Vercel hosting

**Status:** PUBLIC HTTPS alpha at **https://dyrakdgram-web-alpha.vercel.app/**.
This is **not** a production-certified Telegram client. Source deployed from
reviewed Ghost Mode commit `e7148253e27c528c4151ecd1617e630778621359`. Real public-origin
Chromium smoke is green: https://github.com/biramentv-ux/dyrakDGram/actions/runs/46223988879.
No successful Telegram login with a real account or physical iPhone/Safari
end-to-end acceptance is claimed.

## Deployment topology

The official GitHub source stays in `biramentv-ux/dyrakDGram`, branch `main`.
The public browser test site is a **separate Vercel project**:
`dyrakdgram-web-alpha` under the repository owner's own Vercel team.
Its public Vercel-provided address is
**https://dyrakdgram-web-alpha.vercel.app/**. No user-managed DNS changes
were needed, and only this project's Vercel authentication gate was disabled. In particular, **do not edit `CNAME` (`dyrakarmy.eu`) or run the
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

- [x] Unique public HTTPS Vercel URL (not the GitHub Pages custom domain).
- [x] HTTP 200 for `/`, HTML references to `tdweb.js` and
      `browser_bootstrap.js`; HTML is **not** the desktop Tauri entry point.
- [x] Worker JS, TDWeb WASM (9,644,513 bytes) and language bundles load
      with valid content types. Verified from an independent external
      Vercel sandbox via public HTTPS.
- [x] Security headers applied: CSP (only same-origin app code / Telegram
      transport), no framing, no referrer, no MIME sniffing, camera/mic off.
- [x] Actual *public HTTPS* Chromium TDWeb worker reaches the authorization setup without
      a live Telegram account. No API credentials in CI.
- [ ] Native user-driven sign-in, chat sending and logout tested separately
      with a dedicated test account before calling this production ready.
- [ ] Verify Safari/iPhone, Firefox, mobile interactions, browser storage
      disposal and Telegram session revocation on real devices.

## Publishing status and ongoing updates

The latest Ghost Mode production deployment is **READY** and publicly reachable
at https://dyrakdgram-web-alpha.vercel.app/ from GitHub `main` commit
`e7148253e27c528c4151ecd1617e630778621359`
(Vercel deployment `dpl_3iCmTZQi9vN4swTccucnasy3puDX`).
The deployment built the complete TDWeb WASM bundle and passed 57 source
tests, including opt-in Ghost journal event and privacy checks.
An independent HTTPS probe confirmed live `ghost-mode`,
`archive-deleted`, `ghost-journal-panel`, `ghost_journal.js`,
TDWeb worker JS, locale bundles and strict CSP. No real Telegram login
was performed during this probe.

**GitHub connection has since been established:** Vercel now reports the
`dyrakdgram-web-alpha` project linked to
`github.com/biramentv-ux/dyrakDGram`. The reviewed Ghost Mode
`main` commit was automatically deployed. Continuous delivery must still
be gated on successful CI and reviewed changes; Vercel's Git integration is
not a substitute for security, account, or device-level release approval.
No GitHub Pages or custom-domain/DNS migration took place.

Successful external verification (no Telegram secrets supplied): HTTP 200
for `/`, `/tdweb.js`, `/browser_bootstrap.js`, `/i18n_packs.js`,
`/manifest.webmanifest`, worker
`/6c401ab23349ce7bcf14.worker.js` and
`/3dee0f934ca1a5946a253599e3e442c6.wasm`; the last resource was
served as `application/wasm`. HTTP security headers including
Content-Security-Policy, no-store, nosniff and no-referrer were verified.
The external GitHub Chrome smoke then passed the actual TDWeb
`authorizationStateWaitTdlibParameters` start flow and the 3 supported
locale switches. **No real Telegram-account authorization was attempted**.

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

## Requested GitHub Pages URL (separate from the existing Vercel alpha)

The owner requested **https://biramentv-ux.github.io/dyrakDGram/** as another public entrypoint. Source now includes a Pages-ready root deployment and fail-closed domain checks; no live Pages publication is claimed. Details and exact owner steps: [GitHub Pages deployment](GITHUB_PAGES_DEPLOY.md).

## Never replace the GitHub Pages website by accident

The existing `.github/workflows/publish-browser.yml` is deliberately
**not invoked** during this deployment. It requires an explicit owner
confirmation precisely because the repo includes `CNAME` for
`dyrakarmy.eu`. All new browser releases are isolated under Vercel unless
a future documented migration explicitly changes that decision.
