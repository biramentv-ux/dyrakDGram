import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {TEN_PACK,TenPackSession,convertUnit} from "../web/app/ten_pack_core.js";
const vectors=JSON.parse(readFileSync(new URL("../shared/plugins/stage3_units_vectors.json",import.meta.url),"utf8"));
test("ten-pack uses exactly ten distinct, real catalog IDs",()=>{
 const catalog=JSON.parse(readFileSync(new URL("../shared/plugins/legacy_catalog.json",import.meta.url),"utf8"));
 const manifest=JSON.parse(readFileSync(new URL("../shared/plugins/ten_pack_v1.json",import.meta.url),"utf8"));
 assert.equal(manifest.plugin_count,10);
 assert.equal(manifest.default_enabled,false);
 assert.equal(manifest.autoload,false);
 assert.equal(manifest.physical_device_verified,false);
 assert.deepEqual(manifest.entries.map(x=>x.id),TEN_PACK.map(x=>x.id));
 assert.ok(manifest.entries.every(x=>x.permission && x.web_module && x.flutter_module));
 assert.equal(TEN_PACK.length,10);
 assert.equal(new Set(TEN_PACK.map(p=>p.id)).size,10);
 assert.ok(TEN_PACK.every(p=>catalog.legacy_plugins.some(x=>x.id===p.id&&x.name===p.name)));
});
test("session grants are opt-in, revoke private content and reset on logout",()=>{
 const state=new TenPackSession();
 for(const p of TEN_PACK)assert.equal(state.enabled(p.id),false);
 assert.throws(()=>state.addNote("private"),/not granted/);
 state.setEnabled("legacy-043",true);
 const note=state.addNote("Dyrak private task");
 assert.equal(note.text,"Dyrak private task");
 assert.equal(state.snapshot("notes").length,1);
 state.setEnabled("legacy-043",false);
 state.setEnabled("legacy-043",true);
 assert.equal(state.snapshot("notes").length,0);
 state.addNote("temporary");
 state.reset();
 assert.equal(state.enabled("legacy-043"),false);
 assert.throws(()=>state.snapshot("notes"),/not granted/);
});
test("tasks, notes and flashcards are functional, bounded and text-only",()=>{
 const state=new TenPackSession();
 for(const id of ["legacy-042","legacy-043","legacy-097"])state.setEnabled(id,true);
 const task=state.addTask("Доклад");
 assert.equal(state.snapshot("tasks")[0].done,false);
 state.toggleTask(task.id);
 assert.equal(state.snapshot("tasks")[0].done,true);
 state.remove("tasks",task.id);
 assert.equal(state.snapshot("tasks").length,0);
 assert.throws(()=>state.addNote("<script>"+ "x".repeat(300)+"</script>"),/long/);
 assert.equal(state.addNote("<script>alert(1)</script>").text,"<script>alert(1)</script>");
 const card=state.addCard("2+2","4");
 assert.equal(state.snapshot("cards")[0].back,"4");
 state.remove("cards",card.id);
 assert.equal(state.snapshot("cards").length,0);
 for(let i=0;i<32;i++)state.addTask("task "+i);
 assert.throws(()=>state.addTask("overflow"),/limit/);
 assert.throws(()=>state.addNote("a\nb"),/unsafe/);
});
test("theme and economy preferences require a per-feature grant",()=>{
 const s=new TenPackSession();
 assert.throws(()=>s.setTheme("light"),/not granted/);
 s.setEnabled("legacy-017",true);s.setTheme("light");
 s.setEnabled("legacy-018",true);s.setAccent("violet");
 s.setEnabled("legacy-020",true);s.setEconomy(true);
 assert.equal(s.theme,"light");assert.equal(s.accent,"violet");assert.equal(s.economy,true);
 s.setEnabled("legacy-017",false);assert.equal(s.theme,"dark");
 s.reset();assert.equal(s.accent,"blue");assert.equal(s.economy,false);
 assert.throws(()=>s.setEnabled("legacy-001",true),/Unknown/);
});
test("unit conversions match shared JS/Dart fixture vectors",()=>{
 assert.equal(vectors.schema_version,1);
 for(const [input,mode,expected] of vectors.valid)assert.equal(convertUnit(input,mode),expected,mode);
 for(const [input,mode] of vectors.invalid)assert.throws(()=>convertUnit(input,mode),Error,mode);
});
test("pack implementation has no network, eval, credentials, direct send or persistence",()=>{
 for(const file of ["ten_pack_core.js","ten_pack_ui.js"]){
  const source=readFileSync(new URL("../web/app/"+file,import.meta.url),"utf8");
  for(const disallowed of ["eval(","new Function(","fetch(","XMLHttpRequest",
   "localStorage","indexedDB","sessionStorage","telegram_send","sendMessage","innerHTML"]){
   assert.equal(source.includes(disallowed),false,file+" : "+disallowed);
  }
 }
});
