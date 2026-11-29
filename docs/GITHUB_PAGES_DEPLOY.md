# GitHub Pages deployment: https://biramentv-ux.github.io/dyrakDGram/

## Status and why we cannot silently publish

**Target:** the real TDWeb/WebAssembly browser app at the repository's
**project-site root**, without a redirect to an obsolete demo landing page:
https://biramentv-ux.github.io/dyrakDGram/

**Initial implementation: automatic CI-gated deployment is configured in source; not a verified live deployment until GitHub Actions has deployed and post-deploy smoke succeeds.**
The current main branch contains **CNAME = `dyrakarmy.eu`** and older release
notes identify a pre-existing GitHub Pages custom-domain website. Replacing
this Pages deployment or unbinding its domain can disrupt that site.

The workflow automatically attempts publication after the four required GitHub Actions check suites finish successfully on the **same current `main` SHA**. It also supports an owner-triggered manual run. It **fails closed** if the GitHub Pages API reports an **active**
custom domain, or Pages is not configured with **GitHub Actions** as its
build source. The source-branch `CNAME` alone does **not** prove that a
custom domain is active: GitHub Pages Actions ignores source-branch `CNAME`
files, and the deployment artifact never includes one. The existing file
is preserved. No DNS records, unrelated websites or Vercel projects are
changed by this work.

A repository can have only one GitHub Pages project deployment and its
associated active custom domain. Publishing to the default
`biramentv-ux.github.io/dyrakDGram/` route while the repository site is
bound to `dyrakarmy.eu` can redirect users to or replace the custom-domain
site. Therefore this cannot safely be turned on automatically.

## Safe deployment procedure (repository owner)

1. **Assess the existing site first.** Inspect GitHub **Settings → Pages**,
   its Custom domain, Source and current deployed website. Decide whether
   `dyrakarmy.eu` must retain the current site. If it must, preserve it and
   do not run this workflow. You cannot use this repository's Pages site for
   an independent default-domain app in parallel.
2. **Only after an intentional migration:** move the custom-domain website to
   another host if required, then remove the configured **Custom domain**
   in Settings → Pages. **Do not automatically delete the repository's
   root `CNAME`** or edit DNS; GitHub Actions ignores that file. Any DNS
   changes require a separate, verified hosting migration.
3. Under **Settings → Pages → Build and deployment → Source**, choose
   **GitHub Actions**. This is a repository setting; committing a workflow
   does not prove the setting has changed.
4. Wait until the exact current **main** SHA has successful **Telegram
   Desktop checks**, **iOS and Android mobile source checks**, **CodeQL
   Advanced** and **Telegram Browser TDWeb checks** (push runs for that SHA).
5. After all four exact-main CI suites are successful, the **`workflow_run` trigger** performs the same verified checks and can deploy the alpha automatically, without DNS changes. Alternatively open GitHub Actions → **Publish audited TDWeb to GitHub Pages (CI-gated, owner opt-in)**, select **Run workflow → main**, and enter `PUBLISH_TDWEB_ALPHA` to run the same checks manually. If any gate fails, the website is **not** replaced.
6. The workflow checks the actual public HTTPS address with real Chromium and compares critical TDWeb Worker/WASM assets to the reviewed SHA-256 file manifest (`browser-assets.json`). Confirm the completed postdeploy checks and successful Actions `deploy-pages` output, then independently
   check over HTTPS in a real browser:
   `https://biramentv-ux.github.io/dyrakDGram/`,
   `/tdweb.js`, `/browser_bootstrap.js`, and the sibling TDWeb worker/WASM
   paths. Verify `#setup` appears after TDWeb authorization initialization,
   BG/EN/RU language changes, responsive layout, and no uncaught errors.
   **No live-URL or account-login success can be claimed without this check.**

## Exactly what gets published

`npm install --prefix web/browser --ignore-scripts --no-audit --no-fund`
loads official TDWeb browser dependencies. The build copies the actual
TDWeb worker and WebAssembly binaries into `web/browser-dist/`.
`node scripts/stage_github_pages.mjs` creates **`web/pages-dist/`** with
the TDWeb application `index.html` directly at the root, all sibling
worker/WASM assets, relative `./` PWA paths and `.nojekyll`.

The stage refuses `CNAME`, `.env`, private database / key files, symlinks,
untrusted paths, missing TDWeb runtime assets and unsafe PWA scope.
A **strict HTML meta Content-Security-Policy** limits scripts, workers and
Telegram network destinations, and a no-referrer meta tag is added.

**GitHub Pages cannot set arbitrary HTTP response headers.** HTML meta CSP
cannot enforce `frame-ancestors`, and it cannot substitute for HTTP
`X-Frame-Options`, `X-Content-Type-Options` or HTTP cache policies. If these
security response headers are mandatory for signing in with valuable accounts,
prefer the separately hosted, independently audited Vercel HTTPS alpha
until a reviewed front-end/CDN is in place.

Browser CI independently tests staged content and boots **real TDWeb WASM in Chromium** without Telegram credentials. It uploads a **Pages-ready artifact** without modifying hosting. The separate **Publish audited TDWeb** workflow can deploy after a complete exact-main CI pass, only when the Pages API confirms no active custom domain and the GitHub Actions source; it verifies the public URL after release. This is not a signed production release.

## QR login published with the browser alpha

The static project-root bundle now includes the pinned local
`qr_generator.js` and `qr_login.js` along with TDWeb WASM. CI verifies
the files and includes them in the exact-commit SHA-256 public asset
manifest. Browser Chromium tests exercise QR matrix generation and canvas
wipe **without collecting any Telegram account credentials**. Only
official TDLib authorization updates can supply the rotating QR token.
Real mobile scan/confirmation and 2FA testing are separate acceptance gates.

## Browser scope and privacy

The website is a client-side TDWeb alpha; it has **no dyrakDGram-owned
Telegram login backend**. Each tester must provide their own
`api_id`/`api_hash` to the local browser TDWeb runtime. Never put
credentials in the repository, workflow inputs or screenshots. GitHub Pages
is publicly accessible. This alpha has not passed real-account login,
full message exchange, physical-device or external security review.

Native Tauri Python plugins, Secret Chats, OS notifications, native
media attachments and multi-account native workers are not available in
GitHub Pages. Nothing in the deployment unlocks paid Telegram features.
