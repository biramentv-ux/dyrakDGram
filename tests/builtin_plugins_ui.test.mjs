import test from "node:test";
import assert from "node:assert/strict";

class E {
 constructor(id="") {
  this.id=id;this.children=[];this.handlers=new Map();this.attributes=new Map();
  this.checked=false;this.disabled=false;this.value="";this.selectedIndex=0;
  this.textContent="";this.open=false;
 }
 get options(){return this.children;}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=[...nodes];}
 addEventListener(name,fn){this.handlers.set(name,fn);}
 querySelectorAll(selector){return selector==="button"?this.children.filter(x=>x.type==="button"):[];}
 setAttribute(name,value){this.attributes.set(name,value);}
 click(){return this.handlers.get("click")?.({target:this});}
 change(){return this.handlers.get("change")?.({target:this});}
}
const elements=new Map();
const get=id=>{if(!elements.has(id))elements.set(id,new E(id));return elements.get(id);};
let available=true,added=[];
const messages=[
 {id:11,date:100,text:"Здравей",is_outgoing:false},
 {id:12,date:110,text:"Благодаря",is_outgoing:true}
];
const handlers=new Map();
globalThis.document={readyState:"complete",getElementById:get,createElement:()=>new E(),
 addEventListener(){}};
globalThis.window={
 DyrakI18n:{locale:"bg"},
 DyrakBuiltInContext:{
  available:()=>available,
  loadedTextMessages:()=>messages,
  appendDraftText:(text)=>{if(!available)return false;added.push(text);return true;}
 },
 addEventListener:(event,fn)=>handlers.set(event,fn)
};
for (const value of ["all","incoming","outgoing"]) {
 const option=new E();option.value=value;
 get("builtin-filter-direction").append(option);
}
await import("../web/app/builtin_plugins_ui.js");

function enable(id){
 const box=get("builtin-enable-"+id);
 box.checked=true;box.change();
}

test("all built-ins remain disabled and off without explicit user grants",()=>{
 assert.equal(get("builtin-enable-011").checked,false);
 assert.equal(get("builtin-reply-apply").disabled,true);
 assert.equal(get("builtin-filter-apply").disabled,true);
 assert.equal(get("builtin-stats-apply").disabled,true);
 assert.equal(get("builtin-emoji-grid").children.length,12);
 assert.equal(get("builtin-emoji-grid").children[0].disabled,true);
});

test("quick replies require enabled plugin, edit draft only",()=>{
 enable("011");
 get("builtin-reply-choice").value="0";
 get("builtin-reply-apply").click();
 assert.deepEqual(added,["Здравей! 👋"]);
 assert.equal(get("builtin-status").textContent.includes("черновата"),true);
 get("builtin-enable-011").checked=false;
 get("builtin-enable-011").change();
 assert.equal(get("builtin-reply-apply").disabled,true);
});

test("local filter renders textContent only without opening Telegram or using HTML",()=>{
 enable("012");
 get("builtin-filter-query").value="Здрав";
 get("builtin-filter-direction").value="incoming";
 get("builtin-filter-apply").click();
 const list=get("builtin-results").children;
 assert.equal(list.length,2);
 assert.match(list[1].children[1].textContent,/Здравей/);
 assert.equal(list[1].children[1].children.length,0);
});

test("stats count only loaded sample; emoji picker requires opt-in",()=>{
 enable("013");
 get("builtin-stats-apply").click();
 assert.match(get("builtin-results").children[0].textContent,/Заредени: 2/);
 get("builtin-emoji-grid").children[0].click();
 assert.equal(added.length,1);
 enable("082");
 get("builtin-emoji-grid").children[0].click();
 assert.equal(added.length,2);
 assert.equal(added[1],"😀");
});

test("chat switch clears any preview; privacy masking and logout revoke all actions",()=>{
 window.DyrakBuiltInPlugins.noteChatChange();
 assert.equal(get("builtin-results").children.length,0);
 available=false;
 window.DyrakBuiltInPlugins.noteChatChange();
 assert.equal(get("builtin-reply-apply").disabled,true);
 assert.equal(get("builtin-stats-apply").disabled,true);
 assert.equal(get("builtin-emoji-grid").children[0].disabled,true);
 window.DyrakBuiltInPlugins.reset();
 assert.equal(get("builtin-enable-012").checked,false);
 assert.equal(get("builtin-enable-082").checked,false);
 assert.equal(get("builtin-plugins-panel").open,false);
});

test("language switch updates labels and translated quick replies",()=>{
 available=true;
 window.DyrakI18n.locale="ru";
 handlers.get("dyrakdgram:languagechange")();
 assert.match(get("builtin-title").textContent,/Встроенные/);
 assert.equal(get("builtin-reply-choice").children[0].textContent,"Привет! 👋");
 assert.equal(get("builtin-reply-caption").textContent,"Быстрые ответы");
});
