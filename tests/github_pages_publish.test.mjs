import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,symlinkSync,writeFileSync}
  from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {stageGithubPages} from "../scripts/stage_github_pages.mjs";

function fixture(){
  const dir=mkdtempSync(join(tmpdir(),"dyrak-pages-"));
  const source=join(dir,"browser-dist"),output=join(dir,"pages");
  mkdirSync(source);
  for(const path of [
    "app.js","browser_runtime.js","browser_bootstrap.js","tdweb.js","i18n_packs.js",
    "icon.png","session.worker.js","qr_generator.js","qr_login.js",
  ])writeFileSync(join(source,path),"/* public self-hosted fixture */");
  writeFileSync(join(source,"client.wasm"),Buffer.from([0,97,115,109,1,0,0,0]));
  writeFileSync(join(source,"manifest.webmanifest"),JSON.stringify({
    id:"./",start_url:"./",scope:"./",name:"dyrakDGram Web"
  }));
  writeFileSync(join(source,"index.html"),
    '<!doctype html><html lang="bg"><head>\n<title>dyrakDGram Web</title>\n' +
    '<script defer src="tdweb.js"></script>\n' +
    '<script type="module" src="browser_bootstrap.js"></script>\n' +
    '</head><body>Telegram client</body></html>');
  return {dir,source,output};
}
function useFixture(run){
  const ctx=fixture();
  try{return run(ctx);}finally{rmSync(ctx.dir,{recursive:true,force:true});}
}
test("Pages publishes actual TDWeb at requested project ROOT, not a placeholder or redirect",()=>useFixture(({source,output})=>{
  const report=stageGithubPages({source,output});
  assert.equal(report.target,"https://biramentv-ux.github.io/dyrakDGram/");
  assert.equal(report.wasm_files,1);
  assert.equal(report.workers,1);
  for(const path of ["index.html","tdweb.js","browser_bootstrap.js","browser_runtime.js",
    "i18n_packs.js","qr_generator.js","qr_login.js","client.wasm",
    "session.worker.js","manifest.webmanifest",".nojekyll"]){
    assert.ok(existsSync(join(output,path)),path);
  }
  assert.equal(existsSync(join(output,"CNAME")),false);
  const listing=JSON.parse(readFileSync(join(output,"browser-assets.json"),"utf8"));
  assert.equal(listing.schema_version,1);
  assert.equal(listing.target,"https://biramentv-ux.github.io/dyrakDGram/");
  assert.ok(listing.assets.some(asset=>asset.path==="index.html"));
  assert.ok(listing.assets.some(asset=>asset.path==="tdweb.js"));
  assert.ok(listing.assets.some(asset=>asset.path==="qr_generator.js"));
  assert.ok(listing.assets.some(asset=>asset.path==="qr_login.js"));
  assert.ok(listing.assets.some(asset=>asset.path==="client.wasm"));
  assert.ok(listing.assets.every(asset=>/^[a-f0-9]{64}$/.test(asset.sha256) && asset.bytes>0));
  assert.equal(existsSync(join(output,"app")),false,"no extra /app redirect base");
  const html=readFileSync(join(output,"index.html"),"utf8");
  assert.match(html,/http-equiv="Content-Security-Policy"/);
  assert.ok(html.indexOf('http-equiv="Content-Security-Policy"') <
    html.indexOf('src="tdweb.js"'),"meta CSP must protect even the first script");
  assert.ok(html.indexOf('http-equiv="Content-Security-Policy"') <
    html.indexOf('src="browser_bootstrap.js"'),"meta CSP precedes module bootstrap");
  assert.match(html,/script-src 'self' 'wasm-unsafe-eval'/);
  assert.match(html,/worker-src 'self' blob:/);
  assert.match(html,/connect-src 'self' https:\/\/\*\.telegram\.org wss:\/\/\*\.telegram\.org/);
  assert.match(html,/name="referrer" content="no-referrer"/);
  assert.doesNotMatch(html,/<base\b|http-equiv=["']refresh/i);
  assert.match(html,/src="tdweb.js"/);
  assert.match(html,/src="browser_bootstrap.js"/);
  assert.equal(JSON.parse(readFileSync(join(output,"manifest.webmanifest")).toString()).start_url,"./");
}));
test("Pages staging fails closed when binary Worker/WASM or metadata is missing",()=>useFixture(({source,output})=>{
  rmSync(join(source,"client.wasm"));
  assert.throws(()=>stageGithubPages({source,output}),/WebAssembly|worker/);
  assert.equal(existsSync(output),false,"don't touch output on invalid input");
}));
test("Pages staging refuses custom CNAME, symlinks and private files",()=>useFixture(({source,output,dir})=>{
  writeFileSync(join(source,"CNAME"),"dyrakarmy.eu");
  assert.throws(()=>stageGithubPages({source,output}),/Private file/);
  rmSync(join(source,"CNAME"));
  writeFileSync(join(source,".env"),"SECRET_IGNORED=not-a-secret");
  assert.throws(()=>stageGithubPages({source,output}),/Private file/);
  rmSync(join(source,".env"));
  try {symlinkSync(join(dir,"outside"),join(source,"private-link"));}
  catch {return;}
  assert.throws(()=>stageGithubPages({source,output}),/Untrusted link/);
}));
test("Pages staging forbids out-of-root PWA scope or unsafe output targets",()=>useFixture(({source,output,dir})=>{
  const path=join(source,"manifest.webmanifest");
  const manifest=JSON.parse(readFileSync(path,"utf8"));
  manifest.start_url="/";
  writeFileSync(path,JSON.stringify(manifest));
  assert.throws(()=>stageGithubPages({source,output}),/PWA scope/);
  assert.throws(()=>stageGithubPages({source,output:source}),/unsafe/);
  assert.throws(()=>stageGithubPages({source,output:dir}),/unsafe/);
}));
test("manual workflow requires exact owner confirmation, refuses custom domains and checks exact main SHA",()=>{
  const workflow=readFileSync(new URL("../.github/workflows/publish-browser.yml",import.meta.url),"utf8");
  assert.match(workflow,/workflow_dispatch:/);
  assert.match(workflow,/workflow_run:/);
  assert.match(workflow,/head_branch == 'main'/);
  assert.match(workflow,/head_repository\.full_name == github\.repository/);
  assert.match(workflow,/workflow_run\.conclusion == 'success'/);
  assert.match(workflow,/needs\.preflight\.outputs\.ready == 'true'/);
  assert.match(workflow,/PUBLISH_TDWEB_ALPHA/);
  assert.match(workflow,/\.cname/);
  assert.match(workflow,/CNAME/);
  assert.match(workflow,/build_type/);
  assert.match(workflow,/scripts\/release_gate\.mjs/);
  assert.match(workflow,/scripts\/stage_github_pages\.mjs/);
  assert.match(workflow,/actions\/deploy-pages@v4/);
  assert.match(workflow,/Wait until the Pages artifact is indexed by GitHub Actions/);
  assert.match(workflow,/GITHUB_RUN_ID/);
  assert.ok(workflow.indexOf("actions/upload-pages-artifact@v3") <
    workflow.indexOf("Wait until the Pages artifact is indexed") &&
    workflow.indexOf("Wait until the Pages artifact is indexed") <
    workflow.indexOf("actions/deploy-pages@v4"),
    "Pages must be indexed before deployment is requested");
  assert.doesNotMatch(workflow,/^\s+push:/m,"publishing must NEVER auto-replace the existing Pages site");
});

test("mobile source checks run on EVERY main push so exact-SHA Pages release gates can pass",()=>{
  const workflow=readFileSync(new URL("../.github/workflows/mobile.yml",import.meta.url),"utf8");
  const push=workflow.split("  push:")[1]?.split("  pull_request:")[0];
  assert.ok(push,"Mobile workflow needs main push trigger");
  assert.match(push,/branches:\s*\[main/);
  assert.doesNotMatch(push,/\bpaths:/,"Mobile must not be skipped for web-only main changes");
});
