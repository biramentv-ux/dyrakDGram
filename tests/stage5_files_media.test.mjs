import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {STAGE5_IDS,Stage5FileSession,fileKind,
 FILE_LIMIT,SINGLE_FILE_LIMIT,TOTAL_FILE_LIMIT,IMAGE_OUTPUT_TYPES
} from "../web/app/stage5_files_core.js";
const load=path=>JSON.parse(readFileSync(new URL("../shared/plugins/"+path,import.meta.url),"utf8"));
const fake=(name,type="audio/mpeg",size=128)=>({name,type,size});

test("stage 5 IDs and platform scope are honest and gated",()=>{
 assert.deepEqual(STAGE5_IDS,["legacy-028","legacy-051","legacy-052","legacy-059","legacy-060"]);
 const catalog=load("legacy_catalog.json"),plan=load("full_catalog_execution_plan.json");
 const scope=load("release_scope.json");
 assert.equal(catalog.total_source_integrated_all_platforms,24);
 assert.equal(catalog.total_integrated_all_platforms,0);
 assert.equal(catalog.stage5_source_implemented_browser_webview,5);
 assert.equal(plan.existing_source_count,29);
 assert.equal(plan.summary.still_pending,70);
 for(const id of STAGE5_IDS){
  const row=catalog.legacy_plugins.find(x=>x.id===id);
  const p=plan.definitions.find(x=>x.id===id);
  const s=scope.entries.find(x=>x.legacy_id===id);
  assert.equal(row.desktop,"source_implemented_builtin_webview");
  assert.equal(row.web,"source_implemented_builtin_webview");
  assert.equal(row.android,"not_integrated");
  assert.equal(row.ios,"not_integrated");
  assert.equal(p.lifecycle,"source_implemented_stage5_webview");
  assert.equal(p.approval_status,"pending");
  assert.equal(s.implementation_status,"source_implemented_webview_only");
  assert.equal(s.approval_status,"pending");
 }
});
test("no auto-enabling; grants and session reset revoke access",()=>{
 const s=new Stage5FileSession();
 for(const id of STAGE5_IDS)assert.equal(s.enabled(id),false);
 assert.throws(()=>s.addFiles([fake("test.mp3")]),/Permission/);
 assert.throws(()=>s.enable("legacy-061",true),/Unknown/);
 s.enable("legacy-028",true);
 const [row]=s.addFiles([fake("test.mp3")]);
 assert.equal(s.list().length,1);
 s.enable("legacy-051",true);
 assert.equal(s.canUse("legacy-051",row),true);
 assert.equal(s.canUse("legacy-052",row),false);
 s.enable("legacy-028",false);
 assert.equal(s.rows.length,0);
 assert.equal(s.canUse("legacy-051",row),false);
 s.reset();
 assert.equal(s.grants.size,0);
 assert.equal(s.rows.length,0);
});
test("bulk file selection is bounded, validated and atomic on failure",()=>{
 const s=new Stage5FileSession();s.enable("legacy-028",true);
 assert.equal(FILE_LIMIT,12);
 assert.equal(SINGLE_FILE_LIMIT,24*1024*1024);
 assert.equal(TOTAL_FILE_LIMIT,96*1024*1024);
 const original=[fake("sound.mp3","audio/mpeg",10)];
 s.addFiles(original);
 for(const item of [
  fake("../secret","audio/mpeg"),fake("folder\\bad.mp3"),
  fake("newline\nfile"),fake("empty.mp3","audio/mpeg",0),
  fake("huge.mp3","audio/mpeg",SINGLE_FILE_LIMIT+1),
  fake("unknown.mp3","audio/bad type"),
 ])assert.throws(()=>s.addFiles([item]),Error);
 assert.throws(()=>s.addFiles([fake("ok"),fake("bad",undefined,0)]),Error);
 assert.equal(s.list().length,1,"invalid batch must not partially commit");
 assert.throws(()=>s.addFiles(Array.from({length:FILE_LIMIT},(_,i)=>fake(i+".mp3"))),/Too many/);
 assert.throws(()=>s.addFiles(Array.from({length:4},(_,i)=>
  fake(i+".mp3","audio/mpeg",SINGLE_FILE_LIMIT))),/Total/);
 assert.equal(s.list().length,1);
});
test("local media format allowlist and filtering never read file bytes",()=>{
 assert.equal(fileKind("audio/mpeg"),"audio");
 assert.equal(fileKind("video/webm"),"video");
 assert.equal(fileKind("image/webp"),"image");
 assert.equal(fileKind("text/html"),"other");
 assert.deepEqual(IMAGE_OUTPUT_TYPES,["image/png","image/jpeg","image/webp"]);
 const s=new Stage5FileSession();s.enable("legacy-028",true);
 const rows=s.addFiles([fake("x.mp3"),fake("y.webm","video/webm"),
  fake("z.webp","image/webp"),fake("page.html","text/html")]);
 s.enable("legacy-051",true);s.enable("legacy-052",true);
 s.enable("legacy-059",true);
 assert.deepEqual(rows.map(row=>row.kind),["audio","video","image","other"]);
 assert.equal(s.canUse("legacy-051",rows[0]),true);
 assert.equal(s.canUse("legacy-052",rows[1]),true);
 assert.equal(s.canUse("legacy-059",rows[2]),true);
 assert.equal(s.canUse("legacy-051",rows[3]),false);
 assert.throws(()=>s.list("audio"),/Permission/);
 s.enable("legacy-060",true);
 assert.equal(s.list("audio").length,1);
 assert.equal(s.list("other").length,1);
 assert.throws(()=>s.list("../all"),/Invalid/);
 s.remove(rows[1].id);
 assert.equal(s.canUse("legacy-052",rows[1]),false);
});
test("browser UI mounts and never accesses Telegram, network or disk privileges",()=>{
 const html=readFileSync(new URL("../web/app/index.html",import.meta.url),"utf8");
 const app=readFileSync(new URL("../web/app/app.js",import.meta.url),"utf8");
 const ui=readFileSync(new URL("../web/app/stage5_files_ui.js",import.meta.url),"utf8");
 const core=readFileSync(new URL("../web/app/stage5_files_core.js",import.meta.url),"utf8");
 const catalog=readFileSync(new URL("../web/app/full_catalog_ui.js",import.meta.url),"utf8");
 assert.match(html,/id="stage5-panel"/);
 assert.match(html,/src="stage5_files_ui\.js"/);
 assert.match(app,/window\.DyrakStage5\?\.reset\(\)/);
 assert.match(app,/window\.DyrakStage5\?\.noteChatChange\(\)/);
 assert.match(catalog,/entry\.stage==="5A"\?"stage5-panel"/);
 assert.match(ui,/createImageBitmap\(file\)/);
 assert.match(ui,/URL\.revokeObjectURL/);
 assert.match(ui,/window\.DyrakBuiltInContext\?\.available/);
 for(const source of [ui,core]){
  for(const disallowed of ["eval(","new Function(","fetch(","XMLHttpRequest",
   "localStorage","indexedDB","sessionStorage","telegram_send","sendMessage",
   "innerHTML","showDirectoryPicker","getFileHandle"]){
   assert.equal(source.includes(disallowed),false,disallowed);
  }
 }
});
