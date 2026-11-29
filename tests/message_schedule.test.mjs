import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const sandbox={window:{}};
runInNewContext(readFileSync(new URL("../web/app/message_schedule.js",import.meta.url),"utf8"),sandbox);
const schedule=sandbox.window.DyrakSchedule;
const vectors=JSON.parse(readFileSync(new URL("../shared/message_schedule_vectors.json",import.meta.url),"utf8"));
for(const c of vectors.cases) test("schedule boundary "+c.id,()=>{
  const t=vectors.now_epoch_seconds*1000,at=t+c.offset*1000;
  if(!c.accepted) {
    assert.throws(()=>schedule.options(at,t),{name:"RangeError"});
  } else {
    const opts=schedule.options(at,t);
    assert.equal(opts["@type"],"messageSendOptions");
    assert.equal(opts.scheduling_state.send_date,at/1000);
    assert.equal(opts.scheduling_state["@type"],"messageSchedulingStateSendAtDate");
    assert.equal(opts.scheduling_state.repeat_period,0);
  }
});
test("invalid calendar formats fail closed",()=>{
  for(const bad of ["2026-02-31T12:00","2026-99-01T00:00","2026-02-01 12:00","nonsense"]) {
    assert.throws(()=>schedule.parseLocal(bad),{name:"RangeError"});
  }
});
test("no execution, network, payment or local send timers",()=>{
  const src=readFileSync(new URL("../web/app/message_schedule.js",import.meta.url),"utf8");
  for(const forbidden of ["fetch(","setTimeout(","__TAURI__","telegram_send","paid_message_star_count"]) {
    assert.equal(src.includes(forbidden),false);
  }
});

test("local datetime parsed only on explicit valid user selection",()=>{
 const start="2026-12-01T12:30";
 const actual=new Date(start);
 const out=schedule.parseLocal(start,actual.getTime()-7200000);
 assert.equal(out.scheduling_state.send_date,Math.floor(actual.getTime()/1000));
});
