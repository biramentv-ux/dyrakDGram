import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {calculateBasic} from "../web/app/builtin_calculator.js";

const fixtures=JSON.parse(readFileSync(new URL(
 "../shared/plugins/stage2_vectors.json",import.meta.url),"utf8"));
test("stage-two JS/Dart fixture parity for bounded arithmetic",()=>{
 assert.equal(fixtures.schema_version,1);
 for(const row of fixtures.valid){
  assert.equal(calculateBasic(row.expression),row.result,row.expression);
 }
 for(const raw of fixtures.invalid){
  assert.throws(()=>calculateBasic(raw),Error,raw);
 }
});
test("calculator has no eval, network, storage or Telegram requests",()=>{
 const calc=readFileSync(new URL("../web/app/builtin_calculator.js",import.meta.url),"utf8");
 for(const bad of ["eval(","Function(","fetch(","telegram_send","sendMessage","localStorage","window.location"]){
  assert.equal(calc.includes(bad),false,bad);
 }
});
test("calculator stages as an opt-in WebView and Flutter extension",()=>{
 const manifest=JSON.parse(readFileSync(new URL("../shared/plugins/legacy_catalog.json",import.meta.url),"utf8"));
 const calc=manifest.legacy_plugins.find(x=>x.id==="legacy-098");
 assert.ok(calc);
 assert.equal(calc.android,"source_implemented_flutter");
 assert.equal(calc.ios,"source_implemented_flutter");
 assert.equal(calc.web,"source_implemented_builtin_webview");
 assert.equal(manifest.total_integrated_all_platforms,0);
 const html=readFileSync(new URL("../web/app/index.html",import.meta.url),"utf8");
 assert.match(html,/id="builtin-enable-098"/);
 assert.match(html,/id="builtin-calc-insert"/);
});
