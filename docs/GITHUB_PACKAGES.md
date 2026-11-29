# dyrakDGram in GitHub Packages (GHCR)

GitHub **Packages** hosts downloadable OCI container images. It is **not**
GitHub Pages, an app store, or a login backend. The GitHub repository's
Packages sidebar links to the container image **after a successful push**.

## Package

- Image: `ghcr.io/biramentv-ux/dyrakdgram-web`
- Package owner: `biramentv-ux`
- Repository linkage: `org.opencontainers.image.source` OCI label and
  publication from this repository using `GITHUB_TOKEN`.
- Tags: `sha-<first 12 commit characters>` (reviewed main SHA) and `main`.
- Registry visibility: newly published packages can initially be private.
  Owner can choose **Package settings → Change visibility → Public** after
  reviewing the actual published content. This does **not** change Pages or DNS.

The OCI image serves the **real TDWeb JavaScript, Worker, WASM and QR encoder**,
not a demo landing page. It is built from `web/pages-dist/` only after QR,
browser runtime, Pages staging and Chromium tests pass. The same staging step
sets a restrictive meta CSP, and nginx sends no-referrer, no-sniff,
frame-deny and no-store response headers.

## CI publication gate

`.github/workflows/publish-ghcr.yml` listens for the four existing
Desktop, Mobile, CodeQL and Browser checks on main, and supports manual
dispatch from main. It only publishes if **all four push-run workflows passed
on the exact current main SHA**, following `scripts/release_gate.mjs`.
PRs and forks cannot publish; the job rechecks the SHA before pushing the
container image. No Pages deployment, domain changes, Telegram secrets or
registry PAT are involved.

**Publication is not automatic proof of a working real-account QR login.**
The QR renders locally from TDLib's rotating authorization link and requires
confirmation in an already logged-in Telegram mobile app. Genuine mobile
scan, confirmation, 2FA, logout and session restoration require supervised
real-device tests with consenting accounts.

## Run a published image

```sh
docker pull ghcr.io/biramentv-ux/dyrakdgram-web:main
docker run --rm -p 127.0.0.1:8080:8080 ghcr.io/biramentv-ux/dyrakdgram-web:main
```

Open `http://localhost:8080/` on the same machine. Browsers treat localhost
as a potentially trustworthy origin; **remote users need an audited HTTPS
reverse proxy** and security headers before real-account testing. A public
GHCR image can be pulled without signing in; a private image needs an
authorized registry login. The container serves static files and is not a
Telegram proxy. TDWeb contacts Telegram directly from the user's browser.
Personal `api_id` and `api_hash` are provided only in the local UI and must
never be placed in CI secrets, URLs, container environment, logs or images.

## Build the same artifact locally

```sh
npm install --prefix web/browser --ignore-scripts --no-audit --no-fund
node scripts/build_browser.mjs
node scripts/stage_github_pages.mjs
docker build -f packaging/Dockerfile --build-arg SOURCE_COMMIT=local -t dyrakdgram-web:local .
docker run --rm -p 127.0.0.1:8080:8080 dyrakdgram-web:local
```

This is a browser alpha, not a signed native installer. Public release
status, device acceptance and web hosting remain separate gates.
