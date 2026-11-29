// Public HTTPS smoke: real Chromium, zero Telegram credentials and no fake sessions.
// This intentionally checks a deployed origin, not the local static preview.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {chromium} from "../web/browser/node_modules/playwright-core/index.mjs";

const BASE="https://dyrakdgram-web-alpha.vercel.app/";

test("public HTTPS origin loads real TDWeb WASM authorization setup and BG/EN/RU",async()=>{
  const executable=[process.env.CHROMIUM_EXECUTABLE,
    "/usr/bin/google-chrome","/usr/bin/google-chrome-stable","/usr/bin/chromium"]
    .find(x=>x&&existsSync(x));
  assert.ok(executable,"Chromium is required for live browser smoke");
  let browser;
  try{
    browser=await chromium.launch({headless:true,executablePath:executable,
      args:["--no-sandbox","--disable-dev-shm-usage"]});
    const context=await browser.newContext({viewport:{width:1280,height:800}});
    const page=await context.newPage();
    const errors=[],network=[];
    page.on("pageerror",e=>errors.push(String(e.message).slice(0,280)));
    page.on("console",m=>{if(m.type()==="error")errors.push(m.text().slice(0,280));});
    page.on("requestfailed",r=>network.push((r.url()+" "+(r.failure()?.errorText||"failed")).slice(0,200)));
    const root=await page.goto(BASE,{waitUntil:"domcontentloaded",timeout:30000});
    assert.equal(root?.status(),200);
    assert.match(await page.title(),/dyrakDGram Web/);
    const headers=root.headers();
    assert.match(headers["content-security-policy"]||"",/default-src 'none'/);
    assert.equal(headers["x-content-type-options"],"nosniff");
    assert.equal(headers["referrer-policy"],"no-referrer");
    assert.equal(await page.locator("#browser-notice").isVisible(),true);
    assert.equal(await page.locator("#profile-create").isVisible(),false);
    try{
      await page.waitForFunction(()=>{
        const setup=document.getElementById("setup");
        return !!setup && !setup.hidden;
      },null,{timeout:55000});
    }catch(e){
      const state=await page.evaluate(()=>({
        status:document.getElementById("status")?.textContent,
        notice:document.getElementById("browser-notice")?.textContent,
        setupHidden:document.getElementById("setup")?.hidden,
        hasTdweb:typeof window.tdweb,
        runtime:typeof window.DyrakWebRuntime,
        scripts:[...document.scripts].map(s=>s.src).filter(Boolean)
      }));
      throw new Error("Real public TDWeb startup failed: "+
        JSON.stringify({state,errors,network,reason:e.message}));
    }
    assert.equal(await page.evaluate(()=>window.DyrakI18n?.setLanguage("en")),true);
    assert.equal(await page.locator("#send").textContent(),"Send");
    assert.equal(await page.evaluate(()=>window.DyrakI18n?.setLanguage("ru")),true);
    assert.equal(await page.locator("#send").textContent(),"Отправить");
    assert.equal(await page.evaluate(()=>window.DyrakI18n?.setLanguage("bg")),true);
    assert.equal(await page.locator("#send").textContent(),"Изпрати");
    assert.equal(errors.length,0,"Live Chromium errors: "+errors.join("; ")+" NETWORK: "+network.join("; "));
    await context.close();
  }finally{await browser?.close();}
});
