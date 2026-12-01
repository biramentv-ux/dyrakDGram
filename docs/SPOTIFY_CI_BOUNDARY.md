# Spotify CI security boundary

## Background

The legacy `.github/workflows/spotify-deploy.yml` workflow ran on every
pull request, even though its `npm ci` started at a repository root without
a root `package.json`. Its GitHub Actions versions were obsolete and the
workflow attempted to package/deploy the unverified
`src/plugins/SpotifyDirectDownload` prototype as a release.

The old pipeline failed at job setup on unrelated Telegram browser PRs. That
is a **CI failure**; it must not be hidden or described as a valid media test.

## Change

The replacement is a clearly named **official Spotify share-link safety**
verification for the independent, local `web/app/spotify_links.js` path.
It uses current checkout/setup-node actions, only read permissions and no
secrets, build, release, Vercel action or publishing step.

The check:

- Executes existing share-link sanitization regression tests.
- Verifies that the browser's entrypoints and packaging script do not load
  the historical direct-downloader prototype.
- Does not attempt to provide Spotify audio downloads or claim a license to
  Spotify tracks. Playback and downloads require official authorization,
  permissions and separate legal/platform compliance review.
- Runs on PRs and main to avoid missing-check ambiguity if a branch rule
  requires it, while not granting production approval.

## Required owner/release review

1. Confirm required status-check names in branch protection. The old
   `test-and-deploy` job is replaced by `Official Spotify share links only`.
   Transition branch rules explicitly if needed; do not silently bypass
   required checks.
2. Keep the legacy downloader unshipped until independently audited.
3. Treat green Spotify link checks as a small safe integration only, not a
   test of full Spotify functionality or Telegram client release readiness.
4. Production release still requires TDLib real-device E2E, six-platform
   exact-SHA checks, verified dependencies and signed binaries.

No DNS, authentication settings, Vercel project settings, GitHub Pages or
production releases are changed by this source patch.
