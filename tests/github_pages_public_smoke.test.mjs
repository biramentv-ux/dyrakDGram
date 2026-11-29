// Real deployed HTTPS check. This is NOT a fake authenticated Telegram session.
// It runs only after the owner's explicit GitHub Pages workflow deployment.
import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {existsSync} from "node:fs";
import {chromium} from "../web/browser/node_modules/playwright-core/index.mjs";

const BASE="https://biramentv-ux.github.io/dyrakDGram/";
const EXPECTED=process.env.GITHUB_SHA;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function get(path,asBytes=false){
  if(path.startsWith("/") || path.includes("..") || !/^[\w./-]+$/.test(path)){
    throw Error("Unsafe Pages path");
  }
  const response=await fetch(BASE+path,{redirect:"manual",
    headers:{"Cache-Control":"no-cache"}});
  assert.equal(response.status,200,"Pages must serve on github.io, without a redirect or a custom-domain takeover: "+path);
  if(response.url!==BASE+path)throw Error("Unexpected Pages redirect: "+response.url);
  return {headers:response.headers,
    value:asBytes?Buffer.from(await response.arrayBuffer()):await response.text()};
}
test("deployed github.io /dyrakDGram/ publishes the exact verified TDWeb SHA and real WASM",async()=>{
  assert.match(EXPECTED||"",/^[a-f0-9]{40}$/,"Exact workflow SHA is required");
  let listing;
  // GitHub Pages CDN propagation is asynchronous; do not accept stale assets.
  for(let attempt=0;attempt<12;attempt++){
    try{
      const response=await get("browser-assets.json");
      const parsed=JSON.parse(response.value);
      if(parsed.source_commit===EXPECTED){listing=parsed;break;}
    }catch(_){ /* Not yet propagated; do not log response content. */ }
    if(attempt<11)await sleep(5000);
  }
  assert.ok(listing,"Published Pages bundle still does not match exact reviewed main SHA");
  assert.equal(listing.target,BASE);
  assert.equal(listing.schema_version,1);
  assert.ok(listing.assets.some(x=>/\.wasm$/.test(x.path)));
  assert.ok(listing.assets.some(x=>/\.worker\.js$/.test(x.path)));
  const required=new Set(["index.html","tdweb.js","browser_bootstrap.js","i18n_packs.js","qr_generator.js","qr_login.js"]);
  for(const asset of listing.assets){
    if(!required.has(asset.path) && !/\.worker\.js$|\.wasm$/i.test(asset.path))continue;
    const remote=await get(asset.path,true);
    assert.equal(remote.value.length,asset.bytes,"Asset size mismatch: "+asset.path);
    assert.equal(createHash("sha256").update(remote.value).digest("hex"),asset.sha256,
      "Unreviewed or stale asset served: "+asset.path);
    if(asset.path.endsWith(".wasm"))assert.match(
      remote.headers.get("content-type")||"",/wasm/,
      "WASM must have an executable WebAssembly MIME type");
    if(asset.path==="index.html"){
      const html=remote.value.toString("utf8");
      assert.match(html,/<meta http-equiv="Content-Security-Policy"/);
      assert.match(html,/src="tdweb.js"/);
      assert.match(html,/src="browser_bootstrap.js"/);
    }
  }
});
test("real GitHub Pages HTTPS Chromium starts TDWeb without storing Telegram credentials",async()=>{
  const executable=[
    process.env.CHROMIUM_EXECUTABLE,"/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable","/usr/bin/chromium",
  ].find(x=>x && existsSync(x));
  assert.ok(executable);
  let browser;
  try{
    browser=await chromium.launch({headless:true,executablePath:executable,
      args:["--no-sandbox","--disable-dev-shm-usage"]});
    const page=await browser.newPage({viewport:{width:1280,height:800}});
    const errors=[];
    page.on("pageerror",err=>errors.push(err.message.slice(0,240)));
    page.on("console",msg=>{if(msg.type()==="error")errors.push(msg.text().slice(0,240));});
    const response=await page.goto(BASE,{waitUntil:"domcontentloaded",timeout:30000});
    assert.equal(response?.status(),200);
    assert.equal(new URL(page.url()).hostname,"biramentv-ux.github.io");
    assert.match(await page.title(),/dyrakDGram Web/);
    assert.equal(await page.locator("meta[http-equiv='Content-Security-Policy']").count(),1);
    await page.waitForFunction(()=>{
      const setup=document.getElementById("setup");
      return setup && !setup.hidden;
    },null,{timeout:55000});
    assert.equal(await page.evaluate(()=>window.DyrakI18n?.setLanguage("en")),true);
    assert.equal(await page.locator("#send").textContent(),"Send");
    assert.equal(await page.evaluate(()=>window.DyrakI18n?.setLanguage("ru")),true);
    assert.equal(await page.locator("#send").textContent(),"Отправить");
    assert.equal(await page.evaluate(()=>window.DyrakI18n?.setLanguage("bg")),true);
    assert.equal(await page.locator("#send").textContent(),"Изпрати");
    assert.deepEqual(errors,[],"Deployed TDWeb browser errors: "+errors.join("; "));
  }finally{
    await browser?.close();
  }
});
