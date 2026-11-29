import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";

const ctx = {window:{}};
runInNewContext(readFileSync(new URL("../web/app/stars_lab.js", import.meta.url),"utf8"),ctx);
const factory = ctx.window.DyrakStarsLab;
const vectors = JSON.parse(readFileSync(new URL("../shared/plugins/stars_lab_vectors.json",import.meta.url),"utf8"));

test("built-in Stars lab is an offline-only plugin with a stable ID",()=>{
  assert.equal(factory.id,vectors.lab_id);
  assert.equal(factory.createLab().snapshot().offline_only,true);
});
for (const scenario of vectors.cases) {
  test("Stars lab: "+scenario.id,()=>{
    const lab=factory.createLab();
    for (const event of scenario.events){
      assert.ok(Object.hasOwn(factory.scenarios,event),"fixture event must be defined");
      lab.dispatch(factory.scenarios[event]);
    }
    const result=lab.snapshot();
    assert.equal(result.simulated_content_unlocked,scenario.unlocked);
    assert.equal(result.simulated_deliveries,scenario.deliveries);
    assert.equal(result.offline_only,true);
  });
}
test("unknown events fail closed and never deliver",()=>{
  const lab=factory.createLab();
  assert.throws(()=>lab.dispatch("arbitrary_telegram_event"),/Unknown/);
  assert.equal(lab.snapshot().simulated_deliveries,0);
});
test("sandbox cannot expose real network, IPC or payment handlers",()=>{
  const lab=factory.createLab();
  assert.equal(Object.keys(lab).sort().join(","),"dispatch,reset,snapshot");
  assert.equal(typeof factory.createLab().dispatch,"function");
  const content=readFileSync(new URL("../web/app/stars_lab.js",import.meta.url),"utf8");
  for(const forbidden of ["telegram_send","__TAURI__","fetch(","XMLHttpRequest","WebSocket","sendStarsForm","invoke("]) {
    assert.equal(content.includes(forbidden),false,"runtime must not refer to "+forbidden);
  }
});
