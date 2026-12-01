# TDWeb-only Vercel deployment boundary

## Why this change is needed

The repository root `vercel.json` had been replaced with a legacy SpotifyDirectDownload-specific build, including a rewrite for `/api/*`, environment mappings and permissive CORS. This contradicted `tests/vercel_publish.test.mjs`, exposed the wrong deployment architecture for the Telegram client, and broke the browser CI's static-only build contract.

This change restores **static, self-hosted official TDWeb/WebAssembly** as the root deployment target. The output is exclusively `web/browser-dist/` and the existing short Vercel runner performs fail-closed browser checks before building.

## Security characteristics

- No Telegram server proxy, backend function, auth callback, dynamic API route or source-tree deployment.
- No `api_id`, `api_hash`, Spotify credentials, Telegram sessions or plugins are shipped through Vercel environment configuration.
- HTTPS-origin CSP restricts scripts to this site, permits WASM and local workers, and limits network transport to Telegram domains.
- No content can be embedded in frames; referrers, framing, MIME sniffing and sensitive permissions are disallowed.
- All static responses use `Cache-Control: no-store`, prioritizing session safety over offline asset caching. This is **not** a PWA offline guarantee.
- This change does not touch any DNS, GitHub Pages settings, custom domains or live deployments.

## Separate Spotify plugin

The old SpotifyDirectDownload Vercel configuration belongs to a **separate, independently reviewed project**, not the browser Telegram client. The historical plugin is not certified for legal streaming or downloads and is not part of this deployment. Its own workflow needs a separate remediation before release. Do not mix it into the Telegram client's static build.

## Deployment and acceptance gates

1. On the exact commit, run `node --test tests/vercel_publish.test.mjs`, browser unit tests and the package build with pinned `tdweb` and QR dependencies.
2. Run Chromium tests checking real TDWeb startup through authorization-setup state, without personal API secrets.
3. Independently review the **Vercel project to repository mapping**. If multiple Vercel projects point at this root, explicitly prevent the unrelated ones from auto-deploying the Telegram client. Do not modify their DNS or access settings.
4. Only after owner review, create a preview deployment and verify CSP/worker/WASM resource loading, then review a production promotion separately.
5. Controlled real-account login, chats, media, logout, session revocation and mobile QA remain blocked until independently measured.

**This PR is configuration-only and must not be interpreted as a completed production deployment.**
