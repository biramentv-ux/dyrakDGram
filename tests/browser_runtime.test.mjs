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

test("archive pin, saved chat and mute cannot smuggle extra TDLib fields",()=>{
  const pin={"@type":"toggleChatIsPinned",chat_id:-100,is_pinned:true,
    chat_list:{"@type":"chatListArchive"}};
  assert.equal(validateBrowserRequest(pin),true);
  assert.throws(()=>validateBrowserRequest({...pin,chat_list:{"@type":"chatListMain",secret:true}}),/закачане/);
  assert.equal(validateBrowserRequest({"@type":"createPrivateChat",user_id:42,force:false}),true);
  assert.throws(()=>validateBrowserRequest({"@type":"createPrivateChat",user_id:42,force:true}),/принудено/);
  const mute={"@type":"setChatNotificationSettings",chat_id:42,notification_settings:{
    "@type":"chatNotificationSettings",use_default_mute_for:false,mute_for:0,
    use_default_sound:true,sound_id:0,use_default_show_preview:true,show_preview:false,
    use_default_disable_pinned_message_notifications:true,disable_pinned_message_notifications:false,
    use_default_disable_mention_notifications:true,disable_mention_notifications:false
  }};
  assert.equal(validateBrowserRequest(mute),true);
  assert.throws(()=>validateBrowserRequest({...mute,notification_settings:{...mute.notification_settings,mute_for:5}}),/заглушаването/);
  assert.equal(validateBrowserRequest({"@type":"getChatFolders"}),true);
  assert.throws(()=>validateBrowserRequest({"@type":"getChatFolders",include_secret:true}),/Папките/);
  const now=Math.floor(Date.now()/1000);
  assert.equal(validateBrowserRequest({"@type":"sendChatAction",chat_id:-100,message_thread_id:0,action:{"@type":"chatActionTyping"}},now),true);
  assert.throws(()=>validateBrowserRequest({"@type":"sendChatAction",chat_id:1,message_thread_id:0,action:{"@type":"chatActionStartPlayingGame"}},now),/пише/);
  const draft={"@type":"setChatDraftMessage",chat_id:4,message_thread_id:0,draft_message:{"@type":"draftMessage",date:now,input_message_text:{"@type":"inputMessageText",text:{"@type":"formattedText",text:"чернова",entities:[]}}}};
  assert.equal(validateBrowserRequest(draft,now),true);
  assert.equal(validateBrowserRequest({"@type":"setChatDraftMessage",chat_id:4,message_thread_id:0,draft_message:null},now),true);
  assert.throws(()=>validateBrowserRequest({...draft,draft_message:{...draft.draft_message,reply_to:{}}},now),/Черновата/);
  assert.equal(validateBrowserRequest({"@type":"addChatToList",chat_id:4,chat_list:{"@type":"chatListArchive"}},now),true);
  assert.throws(()=>validateBrowserRequest({"@type":"addChatToList",chat_id:4,chat_list:{"@type":"chatListFolder",chat_folder_id:1}},now),/архив/);
  assert.equal(validateBrowserRequest({"@type":"searchPublicChat",username:"telegram"},now),true);
  assert.throws(()=>validateBrowserRequest({"@type":"searchPublicChat",username:"@telegram"},now),/публично/);
  assert.equal(validateBrowserRequest({"@type":"getForumTopics",chat_id:-100,query:"",offset_date:0,offset_message_id:0,offset_message_thread_id:0,limit:20},now),true);
  assert.equal(validateBrowserRequest({"@type":"joinChat",chat_id:-100},now),true);
  assert.throws(()=>validateBrowserRequest({"@type":"leaveChat",chat_id:-100,revoke:true},now),/членство/);
  assert.throws(()=>validateBrowserRequest({"@type":"sendMessage",chat_id:4,message_thread_id:-1,input_message_content:{"@type":"inputMessageText",text:{"@type":"formattedText",text:"hi",entities:[]}}},now),/тема/);
});
