import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {FULL_CATALOG} from "../web/app/full_catalog_registry.js";
import {
 STAGE4_IDS,Stage4Session,OFFLINE_DICTIONARY,OFFLINE_JOKES,
 moneyToCents,centsToText,lookupWord,wordQuiz,checkAnswer,jokeAt
} from "../web/app/stage4_core.js";
const load=path=>JSON.parse(readFileSync(new URL("../shared/plugins/"+path,import.meta.url),"utf8"));
const fixtures=load("stage4_vectors.json");
test("all 105 real IDs have an explicit truthful lifecycle and exact static UI registry parity",()=>{
 const catalog=load("legacy_catalog.json"),plan=load("full_catalog_execution_plan.json");
 const scope=load("release_scope.json");
 assert.equal(catalog.legacy_plugins.length,105);
 assert.equal(plan.definitions.length,105);
 assert.equal(FULL_CATALOG.length,105);
 assert.equal(scope.entries.length,105);
 assert.equal(new Set(FULL_CATALOG.map(x=>x.id)).size,105);
 assert.deepEqual(FULL_CATALOG.map(x=>x.id),catalog.legacy_plugins.map(x=>x.id));
 assert.deepEqual(FULL_CATALOG.map(x=>x.name),catalog.legacy_plugins.map(x=>x.name));
 assert.deepEqual(FULL_CATALOG.map(x=>x.lifecycle),plan.definitions.map(x=>x.lifecycle));
 assert.equal(plan.existing_source_count,29);
 assert.equal(plan.stage5_webview_source_count,5);
 assert.equal(plan.stage4_source_count,8);
 assert.equal(catalog.total_source_integrated_all_platforms,24);
 assert.equal(catalog.total_integrated_all_platforms,0);
 assert.equal(scope.unique_delivery_unit_count,102);
 assert.equal(plan.summary.server_restricted,4);
 assert.equal(plan.summary.placeholders,2);
 assert.equal(plan.summary.still_pending,70);
 const source=new Set(FULL_CATALOG.filter(x=>x.has_source).map(x=>x.id));
 assert.equal(source.size,29);
 assert.equal(plan.definitions.filter(x=>x.lifecycle==="source_implemented_stage4").length,8);
 assert.ok(plan.definitions.filter(x=>["server_enforced_not_implementable",
   "requires_product_definition","planned_requires_individual_implementation"].includes(x.lifecycle))
   .every(x=>!source.has(x.id)));
});
test("8 stage-four plugin IDs are exact, distinct, fully tracked and opt-in",()=>{
 assert.deepEqual(STAGE4_IDS,fixtures.allowed_ids);
 const catalog=load("legacy_catalog.json"),scope=load("release_scope.json");
 for(const id of STAGE4_IDS){
  const entry=catalog.legacy_plugins.find(x=>x.id===id);
  const scopeEntry=scope.entries.find(x=>x.legacy_id===id);
  assert.ok(entry&&scopeEntry);
  assert.equal(entry.web,"source_implemented_builtin_webview");
  assert.equal(entry.desktop,"source_implemented_builtin_webview");
  assert.equal(entry.android,"source_implemented_flutter");
  assert.equal(entry.ios,"source_implemented_flutter");
  assert.equal(entry.stage,4);
  assert.equal(scopeEntry.implementation_status,"source_implemented_cross_platform");
  assert.equal(scopeEntry.approval_status,"pending");
 }
 const s=new Stage4Session();
 for(const id of STAGE4_IDS)assert.equal(s.enabled(id),false);
 assert.throws(()=>s.setEnabled("legacy-001",true),/Unknown/);
});
test("finance values use integer minor units with strict parsing on both platforms",()=>{
 for(const [text,cents,display] of fixtures.valid_money){
  assert.equal(moneyToCents(text),cents);
  assert.equal(centsToText(cents),display);
 }
 for(const value of fixtures.invalid_money){
  assert.throws(()=>moneyToCents(value),Error,value);
 }
 const s=new Stage4Session();
 assert.throws(()=>s.setBudget("100.00"),/disabled/);
 s.setEnabled("legacy-091",true);s.setBudget("100.00");
 s.setEnabled("legacy-092",true);
 const row=s.addExpense("Travel","12.34");
 assert.equal(row.cents,1234);
 assert.deepEqual(s.budgetSummary(),{budget:10000,spent:1234,remaining:8766,count:1});
 s.removeExpense(row.id);
 assert.equal(s.budgetSummary().count,0);
 s.addExpense("Private","1.00");
 s.setEnabled("legacy-092",false);s.setEnabled("legacy-092",true);
 assert.equal(s.snapshot("expenses").length,0);
 assert.throws(()=>s.addExpense("zero","0"),/Zero/);
 assert.throws(()=>s.addExpense("secret\nline","1.00"),/Invalid/);
});
test("plain text editor is bounded and clears local text after grant revocation",()=>{
 const s=new Stage4Session();s.setEnabled("legacy-044",true);
 assert.equal(s.setDocument("Hello\nWorld"),"Hello\nWorld");
 assert.throws(()=>s.setDocument("x".repeat(6001)),/large/);
 assert.throws(()=>s.setDocument("bad\u0000"),/large/);
 s.setEnabled("legacy-044",false);
 assert.equal(s.document,"");
});
test("offline vocabulary, quiz and jokes only return curated local content",()=>{
 assert.equal(OFFLINE_DICTIONARY.length,12);
 for(const [en,bg,ru] of fixtures.dictionary){
  assert.deepEqual(lookupWord(en),{en,bg,ru});
  assert.deepEqual(lookupWord(bg),{en,bg,ru});
  assert.deepEqual(lookupWord(ru),{en,bg,ru});
 }
 assert.equal(lookupWord("not-in-small-glossary"),null);
 assert.deepEqual(wordQuiz(0,"bg"),{prompt:"hello",answer:"здравей"});
 assert.equal(checkAnswer(" ЗДРАВЕЙ ","здравей"),true);
 assert.equal(checkAnswer("different","здравей"),false);
 assert.equal(OFFLINE_JOKES.bg.length,4);
 assert.equal(jokeAt(0,"en"),OFFLINE_JOKES.en[0]);
 assert.equal(jokeAt(5,"ru"),OFFLINE_JOKES.ru[1]);
 assert.throws(()=>wordQuiz(999),/Invalid/);
 assert.throws(()=>lookupWord(" "),/Invalid/);
});
test("water reminder is a bounded foreground timer, not a medical or OS background service",()=>{
 const s=new Stage4Session();
 assert.throws(()=>s.scheduleWater(30,100000),/disabled/);
 s.setEnabled("legacy-103",true);
 for(const item of fixtures.water_status){
  s.scheduleWater(item.after_minutes,item.now);
  const status=s.waterStatus(item.check);
  assert.equal(status.scheduled,true);
  assert.equal(status.due,item.due);
  assert.equal(status.minutesLeft,item.remaining);
 }
 assert.throws(()=>s.scheduleWater(4,100000),/bounds/);
 assert.throws(()=>s.scheduleWater(241,100000),/bounds/);
 s.setEnabled("legacy-103",false);s.setEnabled("legacy-103",true);
 assert.equal(s.waterStatus(100000).scheduled,false);
});
test("habit tracker stores only bounded local names and days, cleared on reset",()=>{
 const s=new Stage4Session();
 assert.throws(()=>s.addHabit("fitness"),/disabled/);
 s.setEnabled("legacy-105",true);
 const h=s.addHabit("Drink water");
 const date="2026-12-04";
 assert.equal(s.toggleHabit(h.id,date),true);
 assert.equal(s.snapshot("habits")[0].days[0],date);
 assert.equal(s.toggleHabit(h.id,date),false);
 s.removeHabit(h.id);
 assert.equal(s.snapshot("habits").length,0);
 assert.throws(()=>s.addHabit("name\nprivate"),/Invalid/);
 s.addHabit("temporary");
 s.reset();
 assert.equal(s.habits.length,0);
 assert.equal(s.grants.size,0);
});
test("stage-four code cannot send, fetch, persist, evaluate or inject HTML",()=>{
 for(const file of ["stage4_core.js","stage4_ui.js","full_catalog_registry.js","full_catalog_ui.js"]){
  const src=readFileSync(new URL("../web/app/"+file,import.meta.url),"utf8");
  for(const forbidden of ["eval(","new Function(","fetch(","XMLHttpRequest",
   "localStorage","indexedDB","sessionStorage","telegram_send","sendMessage","innerHTML"]){
   assert.equal(src.includes(forbidden),false,file+" : "+forbidden);
  }
 }
 const html=readFileSync(new URL("../web/app/index.html",import.meta.url),"utf8");
 assert.match(html,/id="stage4-panel"/);
 assert.match(html,/src="stage4_ui.js"/);
 assert.match(html,/id="full-catalog-panel"/);
 assert.match(html,/src="full_catalog_ui.js"/);
 const app=readFileSync(new URL("../web/app/app.js",import.meta.url),"utf8");
 assert.match(app,/window\.DyrakStage4\?\.reset\(\)/);
 assert.match(app,/window\.DyrakStage4\?\.noteChatChange\(\)/);
});
