import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {buildBrowser} from "../scripts/build_browser.mjs";
import {createBrowserPreview} from "../scripts/serve_browser.mjs";
const fixture=()=>{
 const dir=mkdtempSync(join(tmpdir(),"dyrak-browser-test-")),vendor=join(dir,"vendor");
 mkdirSync(vendor,{recursive:true});
 writeFileSync(join(vendor,"tdweb.js"),"/* test stub, not a Telegram client */");
 writeFileSync(join(vendor,"worker.test.js"),"/* local worker fixture */");
 writeFileSync(join(vendor,"td_wasm.test.wasm"),Buffer.from([0,97,115,109,1,0,0,0]));
 const qrGenerator=join(dir,"qrcode.js");
 writeFileSync(qrGenerator,"/* test-only QR encoder stub, not published */");
 return {dir,vendor,output:join(dir,"out"),qrGenerator};
};
test("build stages self-hosted TDWeb JS/worker/WASM, not a fake web UI",()=>{
 const {dir,vendor,output,qrGenerator}=fixture();
 try{
   const build=buildBrowser({vendor,output,qrGenerator});
   assert.equal(build.wasm_assets,1);
   const html=readFileSync(join(output,"index.html"),"utf8");
   assert.match(html,/browser_bootstrap\.js/);
   assert.match(html,/src="tdweb\.js"/);
   assert.doesNotMatch(html,/<script type="module" src="app\.js"><\/script>/);
   assert.equal(existsSync(join(output,"td_wasm.test.wasm")),true);
   assert.equal(existsSync(join(output,"browser_runtime.js")),true);
   assert.equal(existsSync(join(output,"browser_templates.js")),true);
   assert.equal(existsSync(join(output,"stars_lab.js")),true);
   assert.equal(existsSync(join(output,"icon.png")),true);
   assert.equal(existsSync(join(output,"qr_login.js")),true);
   assert.equal(existsSync(join(output,"qr_generator.js")),true);
   assert.match(html,/src="qr_generator\.js"/);
   assert.ok(html.indexOf('src="qr_generator.js"')<html.indexOf('src="qr_login.js"'));
   assert.match(html,/id="qr-login-canvas"/);
   assert.match(html,/id="auth-method-phone"/);
   assert.match(html,/id="auth-method-qr"/);
   assert.match(html,/https:\/\/web\.telegram\.org\/a\//);
   assert.doesNotMatch(html,/login\.telegram\.org\/widgets/);
   const manifest=JSON.parse(readFileSync(join(output,"manifest.webmanifest"),"utf8"));
   assert.equal(manifest.start_url,"./");
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test("build fails if TDWeb WASM is absent (no false functionality claim)",()=>{
 const {dir,vendor,output,qrGenerator}=fixture();
 try{
   rmSync(join(vendor,"td_wasm.test.wasm"));
   assert.throws(()=>buildBrowser({vendor,output,qrGenerator}),/WASM missing/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test("localhost preview serves WASM correctly and refuses privileged paths",async()=>{
 const {dir,vendor,output,qrGenerator}=fixture();
 const {createServer}=await import("node:http");
 let server;
 try{
   buildBrowser({vendor,output,qrGenerator});
   server=createBrowserPreview({directory:output});
   await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
   const port=server.address().port,base="http://127.0.0.1:"+port;
   const wasm=await fetch(base+"/td_wasm.test.wasm");
   assert.equal(wasm.status,200);
   assert.equal(wasm.headers.get("content-type"),"application/wasm");
   assert.equal(wasm.headers.get("cache-control"),"no-store");
   const home=await fetch(base+"/");
   assert.equal(home.status,200);
   assert.match(await home.text(),/dyrakDGram Web/);
   const denied=await fetch(base+"/", {method:"POST"});
   assert.equal(denied.status,405);
   const missing=await fetch(base+"/no-such-file");
   assert.equal(missing.status,404);
 }finally{
   if(server)await new Promise(resolve=>server.close(resolve));
   rmSync(dir,{recursive:true,force:true});
 }
});
