import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {
 BUILTIN_STAGE1,QUICK_REPLIES,EMOJI_SET,selectLocale,quickReply,selectEmoji,
 composeDraft,normalizeLoadedMessages,filterLoadedMessages,summarizeLoadedMessages
} from "../web/app/builtin_plugins_core.js";

const rows=[
 {id:1,date:100,text:"Здравей",is_outgoing:false},
 {id:2,date:110,text:"Получих информацията",is_outgoing:true},
 {id:3,date:120,text:"Супер 😀",is_outgoing:false}
];
test("stage-one catalog keeps 105 unique historical entries and four truthful WebView implementations",()=>{
 const inventory=JSON.parse(readFileSync(new URL("../shared/plugins/legacy_catalog.json",import.meta.url),"utf8"));
 const scope=JSON.parse(readFileSync(new URL("../shared/plugins/release_scope.json",import.meta.url),"utf8"));
 const ids=BUILTIN_STAGE1.map(x=>x.id);
 assert.deepEqual(ids,["legacy-011","legacy-012","legacy-013","legacy-082"]);
 assert.equal(inventory.legacy_plugins.length,105);
 assert.equal(new Set(inventory.legacy_plugins.map(x=>x.id)).size,105);
 assert.equal(inventory.total_integrated_all_platforms,0);
 assert.equal(inventory.total_source_integrated_all_platforms,16);
 assert.equal(inventory.stage1_source_implemented_browser_webview,4);
 assert.equal(inventory.legacy_plugins.filter(x=>x.web==="source_implemented_builtin_webview").length,15);
 assert.equal(inventory.legacy_plugins.filter(x=>x.desktop==="source_implemented_builtin_webview").length,15);
 assert.ok(inventory.legacy_plugins.filter(x=>ids.includes(x.id)).every(x=>
   x.android==="source_implemented_flutter"&&x.ios==="source_implemented_flutter"&&x.stage===1));
 assert.equal(scope.entries.length,105);
 assert.equal(scope.entries.filter(x=>x.implementation_status==="source_implemented_cross_platform").length,15);
 assert.ok(scope.entries.filter(x=>ids.includes(x.legacy_id)).every(x=>x.approval_status==="pending"));
});
test("quick replies have translations and are inserted into a draft, never sent",()=>{
 for(const lang of ["bg","en","ru"]) {
   assert.equal(QUICK_REPLIES[lang].length,4);
   assert.equal(typeof quickReply(1,lang),"string");
   assert.ok(quickReply(1,lang).length>3);
 }
 assert.equal(selectLocale("it"),"bg");
 assert.equal(composeDraft("Здравей","👋"),"Здравей 👋");
 assert.equal(composeDraft("",quickReply(0)),"Здравей! 👋");
 assert.throws(()=>quickReply(99),/Unknown/);
 assert.throws(()=>composeDraft("A".repeat(4096),"B"),/limit/);
 assert.throws(()=>composeDraft("","abc\u0000"),/Invalid/);
});
test("emoji picker is allowlisted and preserves Unicode code points",()=>{
 assert.ok(EMOJI_SET.includes("❤️"));
 assert.equal(selectEmoji(3),"😂");
 assert.equal([...composeDraft("🙂",selectEmoji(0))].length,3);
 assert.throws(()=>selectEmoji(-1),/Unknown/);
 assert.throws(()=>selectEmoji(123),/Unknown/);
});
test("message filtering works only with provided loaded sample, no Telegram requests",()=>{
 assert.deepEqual(filterLoadedMessages(rows,{query:"здрав"}).map(x=>x.id),[1]);
 assert.deepEqual(filterLoadedMessages(rows,{direction:"outgoing"}).map(x=>x.id),[2]);
 assert.deepEqual(filterLoadedMessages(rows,{direction:"incoming"}).map(x=>x.id),[1,3]);
 assert.deepEqual(filterLoadedMessages(rows,{query:"😀"}).map(x=>x.id),[3]);
 assert.throws(()=>filterLoadedMessages(rows,{direction:"secret"}),/Unsupported/);
 assert.throws(()=>filterLoadedMessages(rows,{query:"x".repeat(101)}),/too long/);
});
test("message statistics count only loaded text rows, never extrapolate total chat history",()=>{
 const s=summarizeLoadedMessages(rows);
 assert.deepEqual(s,{loaded:3,outgoing:1,incoming:2,text:3,sampleOnly:true});
 assert.equal(summarizeLoadedMessages([]).loaded,0);
 assert.equal(Object.isFrozen(s),true);
 assert.equal(rows[0].text,"Здравей");
});
test("opaque 64-bit message ids remain intact without number precision loss",()=>{
 const id="9223372036854775807";
 const matches=filterLoadedMessages([
  {id,text:"large",date:100,is_outgoing:true}
 ],{query:"large"});
 assert.equal(matches.length,1);
 assert.equal(matches[0].id,id);
});
test("untrusted bogus and oversized records are dropped; input is not mutated",()=>{
 const original=JSON.stringify(rows);
 const filtered=normalizeLoadedMessages([...rows,{id:4,text:"evil",is_outgoing:"yes"},
   {id:5,text:"A".repeat(9000),is_outgoing:false},
   {id:6,text:"safe",is_outgoing:false},
   {id:-1,text:"bad",is_outgoing:true}]);
 assert.equal(filtered.length,4);
 assert.deepEqual(filtered.map(x=>x.id),[1,2,3,6]);
 assert.equal(JSON.stringify(rows),original);
 assert.throws(()=>normalizeLoadedMessages(null),TypeError);
});
test("local filter stays bounded even if chat has thousands of loaded messages",()=>{
 const input=Array.from({length:2000},(_,i)=>({id:i+1,text:"match",date:i+1,is_outgoing:true}));
 assert.equal(normalizeLoadedMessages(input).length,500);
 assert.equal(filterLoadedMessages(input,{}).length,100);
});
test("first-party built-in UI has no Telegram direct commands, storage, network or HTML injection",()=>{
 const app=readFileSync(new URL("../web/app/app.js",import.meta.url),"utf8");
 const ui=readFileSync(new URL("../web/app/builtin_plugins_ui.js",import.meta.url),"utf8");
 const core=readFileSync(new URL("../web/app/builtin_plugins_core.js",import.meta.url),"utf8");
 for(const source of [ui,core]){
   for(const forbidden of ["telegram_send","sendMessage","viewMessages","fetch(","XMLHttpRequest",
     "localStorage","indexedDB","sessionStorage","innerHTML","eval(","new Function("]){
       assert.equal(source.includes(forbidden),false,"forbidden "+forbidden);
   }
 }
 assert.match(app,/window\.DyrakBuiltInContext=Object\.freeze/);
 assert.match(app,/currentState==="authorizationStateReady"/);
 assert.match(app,/chat\.has_protected_content!==true/);
 assert.match(app,/chat\.type\?\.\["@type"\]!=="chatTypeSecret"/);
 assert.match(app,/window\.DyrakBuiltInPlugins\?\.reset\(\)/);
 const html=readFileSync(new URL("../web/app/index.html",import.meta.url),"utf8");
 assert.match(html,/src="builtin_plugins_ui\.js"/);
 assert.match(html,/id="builtin-plugins-panel"/);
});
