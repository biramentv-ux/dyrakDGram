import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("GHCR contains only staged real TDWeb, not the repo, credentials or fake QR", () => {
  const docker = read("packaging/Dockerfile");
  const ignore = read(".dockerignore");
  assert.match(docker, /FROM nginxinc\/nginx-unprivileged:/);
  assert.match(docker, /COPY web\/pages-dist\/ \/usr\/share\/nginx\/html\//);
  assert.match(docker, /org\.opencontainers\.image\.source=/);
  assert.match(docker, /org\.opencontainers\.image\.revision=/);
  assert.doesNotMatch(docker, /COPY \.\s|COPY.*(?:src-tauri|\.env|\.git|node_modules)/);
  assert.match(ignore, /!web\/pages-dist\/\*\*/);
  assert.match(ignore, /!packaging\/nginx\.conf/);
});
test("GHCR static server handles WASM, blocks framing and dotfiles", () => {
  const conf = read("packaging/nginx.conf");
  assert.match(conf, /listen 8080;/);
  assert.match(conf, /X-Frame-Options "DENY"/);
  assert.match(conf, /X-Content-Type-Options "nosniff"/);
  assert.match(conf, /application\/wasm/);
  assert.match(conf, /location ~ \/\\\./);
  assert.match(conf, /no-store/);
});
test("GHCR registry uploads are gated to exact audited main commit and four suites", () => {
  const yml = read(".github/workflows/publish-ghcr.yml");
  assert.match(yml, /workflow_run:/);
  assert.match(yml, /workflow_dispatch:/);
  assert.match(yml, /github\.event\.workflow_run\.event == 'push'/);
  assert.match(yml, /head_repository\.full_name == github\.repository/);
  assert.match(yml, /branches: \[main\]/);
  assert.match(yml, /scripts\/release_gate\.mjs/);
  assert.match(yml, /sha-\$\{VALIDATED_SHA:0:12\}/);
  assert.match(yml, /packages: write/);
  assert.match(yml, /GITHUB_TOKEN/);
  assert.match(yml, /docker\/login-action@v3/);
  assert.match(yml, /github_pages_chromium\.test\.mjs/);
  assert.match(yml, /qr_login\.test\.mjs/);
  assert.match(yml, /docker run -d/);
  assert.match(yml, /Content-Type: application\/wasm/);
  assert.doesNotMatch(yml, /(?:GITHUB_PAT|TELEGRAM_API_HASH|TELEGRAM_API_ID)/);
});
test("GHCR documentation explains privacy and public package visibility", () => {
  const docs = read("docs/GITHUB_PACKAGES.md");
  assert.match(docs, /ghcr\.io\/biramentv-ux\/dyrakdgram-web/);
  assert.match(docs, /private/);
  assert.match(docs, /real-device tests/);
  assert.match(docs, /HTTPS/);
  assert.match(docs, /docker run/);
});
