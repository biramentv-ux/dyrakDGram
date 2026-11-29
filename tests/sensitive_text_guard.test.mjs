import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const ctx={window:{}};
runInNewContext(readFileSync(new URL("../web/app/sensitive_text_guard.js",import.meta.url),"utf8"),ctx);
const guard=ctx.window.DyrakSensitiveTextGuard;
const samples=JSON.parse(readFileSync(new URL("../shared/sensitive_text_vectors.json",import.meta.url),"utf8"));
for(const s of samples.cases) test("sensitive text: "+s.id,()=>{
  assert.deepEqual([...guard.categories(s.sample)],s.matches);
  assert.equal(guard.flagged(s.sample),s.matches.length>0);
});
test("no code path for logging, network, plugin I/O or Telegram IPC",()=>{
 const src=readFileSync(new URL("../web/app/sensitive_text_guard.js",import.meta.url),"utf8");
 for(const forbidden of ["console.","localStorage","sessionStorage","fetch(","__TAURI__","telegram_send","window.location","navigator.clipboard"]){
   assert.equal(src.includes(forbidden),false);
 }
});
