import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,mkdirSync} from "node:fs";
import {createHash,generateKeyPairSync,sign} from "node:crypto";
import {canonical} from "../scripts/plugin_security.mjs";
import {resolve,join} from "node:path";
import {chromium} from "../web/browser/node_modules/playwright-core/index.mjs";
import {createBrowserPreview} from "../scripts/serve_browser.mjs";

test("real Chromium loads self-hosted TDWeb worker and reaches Telegram login setup without credentials",async()=>{
 const executable=[process.env.CHROMIUM_EXECUTABLE,"/usr/bin/google-chrome",
   "/usr/bin/google-chrome-stable","/usr/bin/chromium","/usr/bin/chromium-browser"]
   .find(p=>p && existsSync(p));
 assert.ok(executable,"A real Chromium/Google Chrome binary is required");
 const server=createBrowserPreview();
 let browser;
 try{
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  browser=await chromium.launch({headless:true,executablePath:executable,
    args:["--no-sandbox","--disable-dev-shm-usage"]});
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const errors=[],network=[];
  page.on("pageerror",error=>errors.push(String(error.message).slice(0,350)));
  page.on("console",msg=>{
    if(msg.type()==="error" || msg.type()==="warning")
      errors.push(("console:"+msg.text()).slice(0,350));
  });
  page.on("requestfailed",req=>{
    network.push((req.url()+" : "+(req.failure()?.errorText||"failed")).slice(0,350));
  });
  await page.goto("http://127.0.0.1:"+server.address().port+"/",{
    waitUntil:"domcontentloaded",timeout:25000});
  assert.match(await page.title(),/dyrakDGram Web/);
  assert.equal(await page.locator("#browser-notice").isVisible(),true);
  assert.equal(await page.locator("#profile-create").isVisible(),false);
  // The tdweb package must run its WASM worker and emit the real TDLib
  // authorization state, not merely render static login placeholders.
  try {
    await page.waitForFunction(()=>{
      const setup=document.getElementById("setup");
      return setup && !setup.hidden;
    },null,{timeout:45000});
  } catch(error) {
    const state=await page.evaluate(()=>({
      status:document.getElementById("status")?.textContent,
      browserNotice:document.getElementById("browser-notice")?.textContent,
      setupHidden:document.getElementById("setup")?.hidden,
      tdwebType:typeof window.tdweb,
      tdwebExports:window.tdweb?Object.keys(window.tdweb).slice(0,8):[],
      runtimeType:typeof window.DyrakWebRuntime,
      initScripts:[...document.scripts].map(x=>x.getAttribute("src")).filter(Boolean)
    }));
    throw new Error("TDWeb browser startup failed: "+
      JSON.stringify({state,errors,network,reason:String(error.message)}));
  }
  assert.equal(errors.length,0,"Browser JavaScript errors: "+errors.join("; ")+" Network: "+network.join("; "));
  assert.equal(await page.locator("#database-passphrase").getAttribute("required"),null);
  assert.match(await page.locator("#status").innerText(),/TDLib/);
  // Run a REAL signed .wasm module in the packaged browser (not a mock executor).
  const {privateKey,publicKey}=generateKeyPairSync("ed25519");
  const wasm=Buffer.from([
    0,97,115,109,1,0,0,0,1,7,1,96,2,127,127,1,127,3,2,1,0,
    5,4,1,1,1,16,7,22,2,6,109,101,109,111,114,121,2,0,
    9,116,114,97,110,115,102,111,114,109,0,0,10,6,1,4,0,32,1,11
  ]);
  const body={
    schema_version:2,package_id:"chromium-identity",
    package_version:"1.0.0",minimum_host_version:"0.4.0",
    platforms:["web","windows","macos","linux"],
    capabilities:["text.transform_local"],execution_kind:"wasm_pure",
    payload_sha256:createHash("sha256").update(wasm).digest("hex"),
    signer_key_id:"chromium-test-key"
  };
  const manifest={...body,signature_ed25519:sign(null,Buffer.from(canonical(body)),privateKey).toString("base64")};
  await page.evaluate(()=>{
    document.querySelector("#messenger").hidden=false;
    document.querySelector("#message").disabled=false;
    document.querySelector("#message").value="Тест за подписан WASM";
  });
  await page.locator("#signed-wasm-manager > summary").click();
  await page.locator("#signed-plugin-manifest").setInputFiles({
    name:"plugin.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(manifest))
  });
  await page.locator("#signed-plugin-wasm").setInputFiles({
    name:"plugin.wasm",mimeType:"application/wasm",buffer:wasm
  });
  await page.locator("#signed-plugin-spki").fill(
    publicKey.export({format:"der",type:"spki"}).toString("base64"));
  await page.locator("#signed-plugin-trust").check();
  await page.locator("#signed-plugin-grant").check();
  page.once("dialog",dialog=>dialog.accept());
  await page.locator("#signed-plugin-install").click();
  await page.waitForFunction(()=>document.getElementById("signed-plugin-status")
    ?.textContent.includes("Подписът е проверен"));
  await page.locator("#signed-plugin-run").click();
  await page.waitForFunction(()=>document.getElementById("signed-plugin-insert")
    ?.disabled===false);
  assert.equal(await page.locator("#signed-plugin-preview").inputValue(),"Тест за подписан WASM");
  assert.equal(await page.locator("#message").inputValue(),"Тест за подписан WASM");
  // TDWeb remains unauthenticated in this smoke test and can hide #messenger
  // asynchronously. Keep only the test harness's visible composer unhidden.
  await page.evaluate(()=>{
    document.querySelector("#messenger").hidden=false;
    document.querySelector("#signed-wasm-manager").open=true;
    document.querySelector("#message").disabled=false;
  });
  await page.locator("#signed-plugin-insert").click();
  assert.equal(await page.locator("#message").inputValue(),"Тест за подписан WASM");
  await page.locator("#signed-plugin-revoke").click();
  assert.equal(await page.locator("#signed-plugin-run").isDisabled(),true);
  assert.match(await page.locator("#signed-plugin-details").innerText(),/ОТНЕТО/);
  assert.equal(errors.length,0,"WASM UI introduced console errors: "+errors.join("; "));
  await page.setViewportSize({width:390,height:780});
  assert.equal(await page.locator("#browser-notice").isVisible(),true);
 }finally{
  if(browser)await browser.close();
  await new Promise(resolve=>server.close(resolve));
 }
});
