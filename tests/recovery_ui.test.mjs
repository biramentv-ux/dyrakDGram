import test from "node:test";
import assert from "node:assert/strict";

class Element {
 constructor(id="") {
   this.id=id;this.value="";this.textContent="";this.hidden=false;this.disabled=false;
   this.files=[];this.children=[];this.handlers=new Map();this.attributes=new Map();
 }
 addEventListener(type,fn){this.handlers.set(type,fn);}
 setAttribute(key,value){this.attributes.set(key,value);}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=[...nodes];}
 click(){return this.handlers.get("click")?.({target:this,preventDefault(){}});}
 change(){return this.handlers.get("input")?.({target:this});}
 showModal(){this.open=true;}
 close(){this.open=false;}
}

const elements=new Map(), get=id=>{
 if(!elements.has(id))elements.set(id,new Element(id));
 return elements.get(id);
};
let auth=true,chatId=55,restricted=false,invokeCount=0,callback=null;
globalThis.document={
 readyState:"complete",getElementById:get,createElement:()=>new Element(),
 addEventListener(){},body:new Element("body")
};
globalThis.window={
 DyrakI18n:{locale:"bg"},
 DyrakRecoveryContext:{
   selectedChatId:()=>chatId,
   isAuthorized:()=>auth,
   isRestricted:()=>restricted
 },
 __TAURI__:{
   event:{listen:async(name,fn)=>{assert.equal(name,"telegram:event");callback=fn;return()=>{callback=null;};}},
   tauri:{invoke:async(method,{request})=>{
     assert.equal(method,"telegram_send");
     assert.equal(request["@type"],"getChatHistory");
     assert.equal(request.chat_id,chatId);
     assert.equal(request.limit<=50,true);
     assert.equal(request.only_local,false);
     invokeCount++;
     callback?.({payload:{"@type":"messages","@extra":request["@extra"],
       total_count:1,messages:[{id:100,chat_id:chatId,date:1796112000,
         content:{"@type":"messageText",text:{text:"tdlib evidence"}}}]}});
   }}
 },
 addEventListener(){}
};
globalThis.confirm=()=>true;

const ui=await import("../web/app/recovery_ui.js");

test("recovery modal opens without any Telegram authorization",()=>{
 get("recovery-open").click();
 assert.equal(get("recovery-dialog").open,true);
 assert.match(get("recovery-title").textContent,/възстановяване/i);
 get("recovery-close").click();
 assert.equal(get("recovery-dialog").open,false);
});

test("import actual selected JSON file locally, filter safely, and discard on reset",async()=>{
 const sample=JSON.stringify({name:"own export",messages:[{id:7,from:"me",text:"local message",date:"2026-01-03"}]});
 get("recovery-files").files=[{name:"result.json",size:sample.length,text:async()=>sample}];
 await get("recovery-import").click();
 assert.match(get("recovery-status").textContent,/Импортирани/);
 assert.match(get("recovery-stats").textContent,/Съобщения: 1/);
 assert.equal(get("recovery-json").disabled,false);
 assert.equal(get("recovery-csv").disabled,false);
 get("recovery-search").value="missing";
 get("recovery-search").change();
 assert.match(get("recovery-results").children[0].textContent,/Няма резултати/);
 get("recovery-search").value="local";
 get("recovery-search").change();
 assert.equal(get("recovery-results").children.length,1);
 window.DyrakRecoveryClear();
 assert.match(get("recovery-stats").textContent,/Съобщения: 0/);
 assert.equal(get("recovery-json").disabled,true);
});

test("scanner lists metadata without opening local files or Telegram session stores",()=>{
 get("recovery-folder").files=[
   {name:"result.json",size:123,webkitRelativePath:"Export/result.json",
     text(){throw Error("must not read")}},
   {name:"clip.mp4",size:777,webkitRelativePath:"Export/videos/clip.mp4",
     arrayBuffer(){throw Error("must not read")}},
   {name:"auth.session",size:123,webkitRelativePath:"Export/auth.session",
     text(){throw Error("must not read")}}
 ];
 get("recovery-scan").click();
 assert.match(get("recovery-stats").textContent,/Сканирани: 3/);
 assert.match(get("recovery-stats").textContent,/Пропуснати: 1/);
 assert.equal(get("recovery-json").disabled,false);
 assert.equal(get("recovery-csv").disabled,true);
 const rendered=get("recovery-results").children.map(x=>
   x.children?.map(y=>y.textContent).join(" ")||x.textContent).join(" ");
 assert.match(rendered,/clip.mp4/);
 assert.equal(rendered.includes("auth.session"),false);
});

test("TDLib history requires explicit authorization and refuses restricted chats",async()=>{
 window.DyrakRecoveryClear();
 auth=false;
 await get("recovery-tdlib").click();
 assert.match(get("recovery-status").textContent,/Изисква се/);
 assert.equal(invokeCount,0);
 auth=true;restricted=true;
 await get("recovery-tdlib").click();
 assert.equal(invokeCount,0);
 restricted=false;
 await get("recovery-tdlib").click();
 assert.equal(invokeCount,1);
 assert.match(get("recovery-status").textContent,/Извлечени/);
 assert.match(get("recovery-stats").textContent,/Съобщения: 1/);
 assert.equal(callback,null);
});

test("logout/reset clears TDLib evidence independently of window/dialog lifetime",()=>{
 window.DyrakRecoveryClear();
 assert.match(get("recovery-stats").textContent,/Съобщения: 0/);
 assert.equal(get("recovery-json").disabled,true);
 assert.equal(get("recovery-csv").disabled,true);
});
