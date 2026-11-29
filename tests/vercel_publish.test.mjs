// Regression guard: Vercel publishes ONLY the audited static TDWeb tree.
// No Telegram API credentials, session stores, source files or other domains
// should be pushed into the production deployment.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const config=JSON.parse(readFileSync(new URL("../vercel.json",import.meta.url),"utf8"));
const byName=new Map((config.headers?.[0]?.headers||[]).map(h=>[h.key,h.value]));

test("public web alpha is isolated static browser-dist, not a repository dump",()=>{
  assert.equal(config.framework,null);
  assert.equal(config.outputDirectory,"web/browser-dist");
  assert.match(config.installCommand,/--ignore-scripts/);
  assert.equal(config.buildCommand,"node scripts/build_vercel_browser.mjs");
  assert.ok(config.buildCommand.length<=256,"Vercel deployment API build command length");
  const runner=readFileSync(new URL("../scripts/build_vercel_browser.mjs",import.meta.url),"utf8");
  assert.match(runner,/spawnSync/);
  assert.match(runner,/scripts\/build_browser\.mjs/);
  assert.match(runner,/tests\/vercel_publish\.test\.mjs/);
  assert.match(runner,/web\/app\/app\.test\.mjs/);
  assert.match(runner,/tests\/qr_login\.test\.mjs/);
  assert.match(runner,/run\.status!==0/);
  assert.equal(config.functions,undefined);
  assert.equal(config.routes,undefined);
  assert.equal(config.rewrites,undefined);
  assert.equal(config.redirects,undefined);
  assert.equal(config.env,undefined);
  assert.equal(config.build?.env,undefined);
});

test("deploy uses no DNS takeover, no leaked remote data and secure headers",()=>{
  assert.equal(config.alias,undefined);
  assert.equal(config.github,undefined);
  assert.equal(byName.get("X-Content-Type-Options"),"nosniff");
  assert.equal(byName.get("Referrer-Policy"),"no-referrer");
  assert.equal(byName.get("X-Frame-Options"),"DENY");
  const csp=byName.get("Content-Security-Policy");
  assert.ok(csp);
  assert.match(csp,/default-src 'none'/);
  assert.match(csp,/script-src 'self' 'wasm-unsafe-eval'/);
  assert.match(csp,/worker-src 'self' blob:/);
  assert.match(csp,/connect-src 'self' https:\/\/\*\.telegram\.org wss:\/\/\*\.telegram\.org/);
  assert.match(csp,/frame-ancestors 'none'/);
  assert.doesNotMatch(csp,/unsafe-inline|https:\s|wss:\s|\*;/);
  assert.equal(byName.get("Cache-Control"),"no-store");
});
