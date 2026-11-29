import test from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {join,resolve} from "node:path";
import {chromium} from "../web/browser/node_modules/playwright-core/index.mjs";
import {createBrowserPreview} from "../scripts/serve_browser.mjs";

// This serves precisely the staged GitHub Pages root, never the source tree.
// localhost is a secure context equivalent for Worker/WASM startup tests.
test("staged /dyrakDGram/ Pages bundle starts real TDWeb in Chromium with CSP",async()=>{
  const executable=[
    process.env.CHROMIUM_EXECUTABLE,
    "/usr/bin/google-chrome","/usr/bin/google-chrome-stable",
    "/usr/bin/chromium","/usr/bin/chromium-browser",
  ].find(file=>file && existsSync(file));
  assert.ok(executable,"Real Chromium executable is required");
  const root=resolve("web/pages-dist");
  assert.ok(existsSync(join(root,".nojekyll")));
  const server=createBrowserPreview({directory:root});
  let browser;
  try {
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    browser=await chromium.launch({headless:true,executablePath:executable,
      args:["--no-sandbox","--disable-dev-shm-usage"]});
    const page=await browser.newPage({viewport:{width:1280,height:800}});
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message.slice(0,350)));
    page.on("console",msg=>{
      if(msg.type()==="error")errors.push(msg.text().slice(0,350));
    });
    await page.goto("http://127.0.0.1:"+server.address().port+"/",
      {waitUntil:"domcontentloaded",timeout:30000});
    assert.match(await page.title(),/dyrakDGram Web/);
    assert.equal(await page.locator("meta[http-equiv='Content-Security-Policy']").count(),1);
    assert.equal(await page.locator("#profile-create").isVisible(),false);
    const qr=await page.evaluate(()=>{
      const canvas=document.createElement("canvas");
      const generator=window.DyrakQrLogin;
      const rendered=generator?.render(canvas,"tg://login?token="+"A".repeat(48));
      const dimensions=canvas.width;
      generator?.clear(canvas);
      return {hasEncoder:typeof window.qrcode==="function",
        drawn:!!rendered && dimensions>80,
        wiped:canvas.width===1 && canvas.hidden};
    });
    assert.deepEqual(qr,{hasEncoder:true,drawn:true,wiped:true});
    assert.equal(await page.locator("#browser-notice").isVisible(),true);
    await page.waitForFunction(()=>{
      const setup=document.getElementById("setup");
      return setup && !setup.hidden;
    },null,{timeout:45000});
    assert.equal(await page.evaluate(()=>window.isSecureContext),true);
    assert.equal(await page.locator("#api-id").count(),1);
    assert.equal(await page.locator("#auth-methods").isVisible(),true);
    assert.equal(await page.locator("#desktop-db-hint").isVisible(),false);
    const manifest=await page.evaluate(async()=>{
      const response=await fetch("./manifest.webmanifest");
      return response.json();
    });
    assert.equal(manifest.scope,"./");
    assert.equal(manifest.start_url,"./");
    const probeWasm=await page.evaluate(async()=>{
      const response=await fetch("./"+document.querySelector(
        'script[src="tdweb.js"]').getAttribute("src"));
      return response.ok;
    });
    assert.equal(probeWasm,true);
    assert.deepEqual(errors,[],"Staged Pages CSP blocked TDWeb: "+errors.join("; "));
  }finally{
    if(browser)await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
});
