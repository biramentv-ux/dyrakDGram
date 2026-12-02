import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createBrowserRuntime,validateBrowserRequest} from "../web/app/browser_runtime.js";

class FakeTdClient {
  static last=null;
  constructor(options){this.options=options;this.sent=[];FakeTdClient.last=this;}
  emit(event){this.options.onUpdate(event);}
  async send(request){
    this.sent.push(request);
    if(request["@type"]==="getChats")return {"@type":"chats",chat_ids:[42],"@extra":request["@extra"]};
    if(request["@type"]==="getAuthorizationState")return {"@type":"authorizationStateWaitTdlibParameters"};
    return {"@type":"ok"};
  }
}
const ready=()=>{
  const rt=createBrowserRuntime({TdClient:FakeTdClient});
  FakeTdClient.last.emit({"@type":"updateAuthorizationState",authorization_state:{"@type":"authorizationStateWaitTdlibParameters"}});
  return rt;
};
test("browser TDWeb mode starts with no server, no disk chat DB and no hidden auth",async()=>{
  const rt=createBrowserRuntime({TdClient:FakeTdClient});
  assert.equal(await rt.tauri.invoke("telegram_status"),"starting");
  assert.equal(FakeTdClient.last.options.useDatabase,false);
  assert.equal(FakeTdClient.last.options.jsLogVerbosityLevel,"error");
  const statuses=[];
  await rt.event.listen("telegram:status",e=>statuses.push(e.payload));
  FakeTdClient.last.emit({"@type":"updateAuthorizationState",
    authorization_state:{"@type":"authorizationStateWaitTdlibParameters"}});
  assert.deepEqual(statuses,["ready"]);
  assert.equal(await rt.tauri.invoke("telegram_status"),"ready");
});
test("late subscribers receive actual authorization, never demo chats",async()=>{
  const rt=ready(),events=[];
  await rt.event.listen("telegram:event",e=>events.push(e.payload));
  await new Promise(resolve=>queueMicrotask(resolve));
  assert.equal(events.length,1);
  assert.equal(events[0]["@type"],"updateAuthorizationState");
  assert.equal(events[0].authorization_state["@type"],"authorizationStateWaitTdlibParameters");
  assert.equal(FakeTdClient.last.sent.length,0);
});
test("configuration is only allowed in TDLib expected state and never forwards DB passphrase",async()=>{
  const rt=createBrowserRuntime({TdClient:FakeTdClient});
  const input={apiId:12345,apiHash:"0".repeat(32),databasePassphrase:"secret-not-saved",useTestDc:true};
  await assert.rejects(rt.tauri.invoke("telegram_configure",input),/очаква/);
  FakeTdClient.last.emit({"@type":"updateAuthorizationState",
    authorization_state:{"@type":"authorizationStateWaitTdlibParameters"}});
  await rt.tauri.invoke("telegram_configure",input);
  const req=FakeTdClient.last.sent.at(-1);
  assert.equal(req["@type"],"setTdlibParameters");
  // Pinned TDWeb 1.8.0's worker dereferences query.parameters directly.
  assert.deepEqual(Object.keys(req).sort(),["@type","parameters"]);
  assert.equal(req.parameters.api_id,12345);
  assert.equal(req.parameters.use_test_dc,true);
  assert.equal(req.parameters.use_message_database,false);
  assert.equal(req.parameters.use_secret_chats,false);
  assert.equal(req.parameters.database_encryption_key,"");
  assert.equal(req.parameters.database_directory,"");
  assert.equal(req.parameters.files_directory,"");
  assert.equal(JSON.stringify(req).includes(input.databasePassphrase),false);
  // TDWeb must be able to assign the OPFS/virtual filesystem root, without a
  // TypeError. Safari had crashed at this exact point with flat parameters.
  assert.doesNotThrow(()=>{req.parameters.database_directory="/tdweb-local-db";});
  assert.equal(req.parameters.database_directory,"/tdweb-local-db");
  await assert.rejects(rt.tauri.invoke("telegram_configure",{...input,apiHash:"broken"}),/Невалидни/);
});
test("TDLib response data is passed through from actual worker, including @extra",async()=>{
  const rt=ready(),events=[];
  await rt.event.listen("telegram:event",e=>events.push(e.payload));
  const request={"@type":"getChats",limit:30,chat_list:{"@type":"chatListMain"},"@extra":"list"};
  await rt.tauri.invoke("telegram_send",{request});
  assert.equal(FakeTdClient.last.sent.at(-1)["@type"],"getChats");
  assert.deepEqual(events.at(-1),{"@type":"chats",chat_ids:[42],"@extra":"list"});
});
test("dangerous request options, paid flags, bypasses and native privilege commands fail closed",async()=>{
  const rt=ready(),bad=["payments.sendStarsForm","setTdlibParameters","readFile","close","deleteAccount","createNewSecretChat"];
  for(const method of bad)await assert.rejects(rt.tauri.invoke("telegram_send",{request:{"@type":method}}),/Неподдържана/);
  for(const command of ["telegram_profile_create","telegram_pick_attachment","telegram_import_template_extension","execShell"])
    await assert.rejects(rt.tauri.invoke(command,{}),/изисква настолното/);
  const msg={"@type":"sendMessage",chat_id:42,
    input_message_content:{"@type":"inputMessageText",text:{"@type":"formattedText",text:"Hi",entities:[]}}};
  assert.equal(validateBrowserRequest(msg),true);
  assert.throws(()=>validateBrowserRequest({...msg,options:{allow_paid_broadcast:true}}),/еднократно/);
  assert.throws(()=>validateBrowserRequest({...msg,options:{paid_message_star_count:100}}),/еднократно/);
  assert.throws(()=>validateBrowserRequest({...msg,chat_id:9007199254740992}),/Невалиден номер/);
  assert.throws(()=>validateBrowserRequest({...msg,input_message_content:{
      "@type":"inputMessageText",text:{text:"",entities:[]}}}),/Разрешени/);
  assert.throws(()=>validateBrowserRequest({"@type":"getChatHistory",limit:101}),/1–100/);
  const presence={"@type":"setOption",name:"online",
    value:{"@type":"optionValueBoolean",value:false}};
  assert.equal(validateBrowserRequest(presence),true);
  assert.throws(()=>validateBrowserRequest({...presence,name:"disable_notifications"}),/presence boolean/);
  assert.throws(()=>validateBrowserRequest({...presence,value:{...presence.value,value:"false"}}),/presence boolean/);
  assert.throws(()=>validateBrowserRequest({"@type":"setOption"}),/presence boolean/);
  assert.equal(validateBrowserRequest({"@type":"activateStoryStealthMode"}),true);
  assert.throws(()=>validateBrowserRequest({"@type":"activateStoryStealthMode",premium:true}),/no parameters/);
  const now=1795910400;
  const scheduled={...msg,options:{"@type":"messageSendOptions",
    scheduling_state:{"@type":"messageSchedulingStateSendAtDate",send_date:now+3600,repeat_period:0}}};
  assert.equal(validateBrowserRequest(scheduled,now),true);
  assert.throws(()=>validateBrowserRequest({...scheduled,options:{...scheduled.options,
    scheduling_state:{...scheduled.options.scheduling_state,repeat_period:86400}}},now),/еднократно/);
});
test("runtime source has no remote credential relay, storage APIs or fake payment events",()=>{
  const src=readFileSync(new URL("../web/app/browser_runtime.js",import.meta.url),"utf8");
  for(const forbidden of ["fetch(","XMLHttpRequest","localStorage","sessionStorage","WebSocket(","payments.sendStarsForm","unlockStarsContent"]){
    assert.equal(src.includes(forbidden),false,forbidden);
  }
});


test("TDWeb accepts only bounded global search and excludes secret-chat methods",async()=>{
  const req={"@type":"searchMessages",query:"спешно",offset:"",limit:40,min_date:0,max_date:0};
  assert.equal(validateBrowserRequest(req),true);
  assert.equal(validateBrowserRequest({...req,offset:"opaque+/cursor=="}),true);
  for(const invalid of [
    {...req,query:" "},{...req,limit:101},{...req,offset:"x".repeat(2049)},
    {...req,filter:{"@type":"searchMessagesFilterPhoto"}},
    {...req,min_date:1},{...req,offset:"bad"+String.fromCharCode(10)+"value"},
  ])assert.throws(()=>validateBrowserRequest(invalid),/search/);
  const runtime=ready();
  await runtime.tauri.invoke("telegram_send",{request:req});
  assert.equal(FakeTdClient.last.sent.at(-1)["@type"],"searchMessages");
  for(const unsafe of ["createNewSecretChat","searchSecretMessages","closeSecretChat"]){
    await assert.rejects(runtime.tauri.invoke("telegram_send",{
      request:{"@type":unsafe,user_id:1,query:"test",offset:"",limit:40}
    }),/Неподдържана/);
  }
});

test("official QR login request is bounded and allowed only while waiting for phone",async()=>{
  const qr={"@type":"requestQrCodeAuthentication",other_user_ids:[],"@extra":"qr-login"};
  assert.equal(validateBrowserRequest(qr),true);
  for(const invalid of [
    {...qr,other_user_ids:[123]},
    {...qr,other_user_ids:"[]"},
    {...qr,other_user_ids:[],"webhook":"https://attacker.test"},
    {...qr,"@extra":"x".repeat(65)},
    {"@type":"requestQrCodeAuthentication"}
  ])assert.throws(()=>validateBrowserRequest(invalid),/QR/);
  const runtime=ready();
  await assert.rejects(runtime.tauri.invoke("telegram_send",{request:qr}),/QR login/);
  FakeTdClient.last.emit({"@type":"updateAuthorizationState",
    authorization_state:{"@type":"authorizationStateWaitPhoneNumber"}});
  await runtime.tauri.invoke("telegram_send",{request:qr});
  assert.equal(FakeTdClient.last.sent.at(-1)["@type"],"requestQrCodeAuthentication");
  assert.deepEqual(FakeTdClient.last.sent.at(-1).other_user_ids,[]);
  const secret="tg://login?token="+"z".repeat(48);
  const events=[];
  await runtime.event.listen("telegram:event",event=>events.push(event.payload));
  FakeTdClient.last.emit({"@type":"updateAuthorizationState",authorization_state:{
    "@type":"authorizationStateWaitOtherDeviceConfirmation",link:secret
  }});
  assert.equal(events.at(-1).authorization_state.link,secret,
    "Token forwarded from Telegram to the local UI, not sent to a QR service");
  await assert.rejects(runtime.tauri.invoke("telegram_send",{request:qr}),/QR login/);
  FakeTdClient.last.emit({"@type":"updateAuthorizationState",
    authorization_state:{"@type":"authorizationStateReady"}});
  await assert.rejects(runtime.tauri.invoke("telegram_send",{request:qr}),/QR login/);
});

test("official SMS/Telegram code resend obeys TDLib next_type, timeout and auth state",async()=>{
  const resend={"@type":"resendAuthenticationCode",reason:null,"@extra":"login-code-resend"};
  assert.equal(validateBrowserRequest(resend),true);
  for(const invalid of [
    {...resend,force_sms:true},
    {...resend,reason:{"@type":"resendCodeReasonUserRequest"}},
    {...resend,"@extra":"x".repeat(65)}
  ]) assert.throws(()=>validateBrowserRequest(invalid),/resend/);
  const runtime=ready();
  await assert.rejects(runtime.tauri.invoke("telegram_send",{request:resend}),/not yet permitted/);
  FakeTdClient.last.emit({"@type":"updateAuthorizationState",authorization_state:{
    "@type":"authorizationStateWaitCode",code_info:{
      type:{"@type":"authenticationCodeTypeTelegramMessage"},
      next_type:{"@type":"authenticationCodeTypeSms"},timeout:15
    }
  }});
  await assert.rejects(runtime.tauri.invoke("telegram_send",{request:resend}),/not yet permitted/);
  FakeTdClient.last.emit({"@type":"updateAuthorizationState",authorization_state:{
    "@type":"authorizationStateWaitCode",code_info:{
      type:{"@type":"authenticationCodeTypeSms"},
      next_type:{"@type":"authenticationCodeTypeSms"},timeout:0
    }
  }});
  await runtime.tauri.invoke("telegram_send",{request:resend});
  assert.equal(FakeTdClient.last.sent.at(-1)["@type"],"resendAuthenticationCode");
  assert.equal(FakeTdClient.last.sent.at(-1).reason,null);
  await assert.rejects(runtime.tauri.invoke("telegram_send",{request:resend}),/not yet permitted/,
    "rapid duplicate code requests are blocked");
  FakeTdClient.last.emit({"@type":"updateAuthorizationState",authorization_state:{
    "@type":"authorizationStateWaitCode",code_info:{
      type:{"@type":"authenticationCodeTypeSms"},next_type:null,timeout:0
    }
  }});
  await assert.rejects(runtime.tauri.invoke("telegram_send",{request:resend}),/not yet permitted/);
  FakeTdClient.last.emit({"@type":"updateAuthorizationState",
    authorization_state:{"@type":"authorizationStateReady"}});
  await assert.rejects(runtime.tauri.invoke("telegram_send",{request:resend}),/not yet permitted/);
});

test("data-only template parser accepts the cross-platform vectors and rejects unbounded input",async()=>{
  const {parseTemplateManifest}=await import("../web/app/browser_templates.js");
  const vectors=JSON.parse(readFileSync(new URL("../shared/plugins/test_vectors.json",import.meta.url),"utf8"));
  for(const item of vectors.valid) assert.ok(parseTemplateManifest(item.raw).templates.length,item.id);
  for(const item of vectors.invalid) assert.throws(()=>parseTemplateManifest(item.raw),item.id);
  assert.throws(()=>parseTemplateManifest("Ж".repeat(20000)),/32 KiB/);
});
const updateTemplateAuthorization=(state)=>FakeTdClient.last.emit({
  "@type":"updateAuthorizationState", authorization_state:{"@type":state}
});
const manifestForBrowser=readFileSync(new URL("../examples/template-extension.json",import.meta.url),"utf8");
test("web template import is session-bound, local, reversible, and never invokes TDLib",async()=>{
  let picks=0;
  const file=new Blob([manifestForBrowser],{type:"application/json"});
  const rt=createBrowserRuntime({TdClient:FakeTdClient,pickTemplate:async()=>{picks++;return file;}});
  const run=rt.tauri.invoke, imported=[];
  await rt.event.listen("telegram:template-extension",e=>imported.push(e.payload));
  await assert.rejects(run("telegram_import_template_extension"),/active browser session/);
  updateTemplateAuthorization("authorizationStateReady");
  await assert.rejects(run("telegram_import_template_extension",{path:"blocked"}),/local file picker/);
  await run("telegram_import_template_extension");
  assert.equal(picks,1);
  assert.deepEqual(imported,[{ok:true}]);
  const {templates,plugins}=await run("telegram_template_extensions");
  assert.ok(templates.length>0);
  assert.equal(plugins.length,1);
  await run("telegram_set_template_extension_enabled",{pluginId:plugins[0].id,enabled:false});
  assert.deepEqual((await run("telegram_template_extensions")).templates,[]);
  await assert.rejects(run("telegram_set_template_extension_enabled",{pluginId:plugins[0].id,enabled:"yes"}),/Invalid/);
  await run("telegram_set_template_extension_enabled",{pluginId:plugins[0].id,enabled:true});
  assert.deepEqual((await run("telegram_template_extensions")).templates,templates);
  await assert.rejects(run("telegram_import_template_extension"),/already installed/);
  assert.deepEqual(FakeTdClient.last.sent,[]);
  await run("telegram_send",{request:{"@type":"logOut"}});
  assert.deepEqual(await run("telegram_template_extensions"),{templates:[],plugins:[]});
  assert.deepEqual(FakeTdClient.last.sent,[{"@type":"logOut"}]);
  updateTemplateAuthorization("authorizationStateWaitPhoneNumber");
  updateTemplateAuthorization("authorizationStateReady");
  assert.deepEqual((await run("telegram_template_extensions")).templates,[]);
});
test("an older Web template picker or file read cannot populate the next signed-in session",async()=>{
  let finishPick, finishRead;
  const rt=createBrowserRuntime({TdClient:FakeTdClient,pickTemplate:()=>new Promise(resolve=>{finishPick=resolve;})});
  const run=rt.tauri.invoke,file=new Blob([manifestForBrowser]);
  updateTemplateAuthorization("authorizationStateReady");
  const pending=run("telegram_import_template_extension");
  await assert.rejects(run("telegram_import_template_extension"),/active browser session/);
  updateTemplateAuthorization("authorizationStateClosing");
  updateTemplateAuthorization("authorizationStateReady");
  finishPick(file);
  await assert.rejects(pending,/session ended/);
  const reading=run("telegram_import_template_extension");
  finishPick({size:file.size,arrayBuffer:()=>new Promise(resolve=>{finishRead=resolve;})});
  await Promise.resolve();
  updateTemplateAuthorization("authorizationStateLoggingOut");
  updateTemplateAuthorization("authorizationStateReady");
  finishRead(await file.arrayBuffer());
  await assert.rejects(reading,/session ended/);
  assert.deepEqual(await run("telegram_template_extensions"),{templates:[],plugins:[]});
  assert.deepEqual(FakeTdClient.last.sent,[]);
});
