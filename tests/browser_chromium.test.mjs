import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,mkdirSync} from "node:fs";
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
  await page.setViewportSize({width:390,height:780});
  assert.equal(await page.locator("#browser-notice").isVisible(),true);
 }finally{
  if(browser)await browser.close();
  await new Promise(resolve=>server.close(resolve));
 }
});
