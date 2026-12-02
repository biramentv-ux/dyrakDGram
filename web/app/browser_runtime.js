// MIT, independently written. Browser-only adapter for official TDWeb.
// All Telegram calls run locally inside the browser TDLib WebAssembly worker.
// Never proxy Telegram credentials, messages or session state to dyrakDGram.
import {createTemplateStore, MAX_TEMPLATE_BYTES} from "./browser_templates.js";

const METHODS = new Set([
  "getAuthorizationState", "setAuthenticationPhoneNumber",
  "checkAuthenticationCode", "resendAuthenticationCode", "checkAuthenticationPassword",
  "setAuthenticationEmailAddress", "checkAuthenticationEmailCode",
  "registerUser", "requestQrCodeAuthentication",
  "getChats", "loadChats", "getChat", "getChatHistory",
  "sendMessage", "editMessageText", "deleteMessages",
  "searchChatMessages", "searchMessages", "searchChatsOnServer", "getMessageProperties",
  "addMessageReaction", "removeMessageReaction", "forwardMessages",
  "viewMessages", "getMe", "logOut", "setOption", "activateStoryStealthMode",
]);
function numberId(value) {
  // Native frontend currently represents chat IDs as JS Numbers.
  return Number.isSafeInteger(value) && value !== 0;
}
export function validateBrowserRequest(request, now=Math.floor(Date.now()/1000)) {
  if (!request || typeof request !== "object" || Array.isArray(request) ||
      !METHODS.has(request["@type"])) throw new Error("Неподдържана TDLib операция.");
  if (JSON.stringify(request).length > 128*1024) throw new Error("Прекалено голяма заявка.");
  const method=request["@type"];
  if (method==="resendAuthenticationCode") {
    if (Object.keys(request).some(key=>!["@type","@extra","reason"].includes(key)) ||
        (request.reason!==undefined && request.reason!==null) ||
        (request["@extra"]!==undefined &&
         (typeof request["@extra"]!=="string" || request["@extra"].length>64))) {
      throw new Error("Invalid Telegram code resend request");
    }
  }
  if (method==="requestQrCodeAuthentication") {
    if (!Array.isArray(request.other_user_ids) ||
        request.other_user_ids.length!==0 ||
        Object.keys(request).some(key=>!["@type","@extra","other_user_ids"].includes(key)) ||
        (request["@extra"]!==undefined &&
         (typeof request["@extra"]!=="string" || request["@extra"].length>64))) {
      throw new Error("Invalid Telegram QR login request");
    }
  }
  if (method === "sendMessage" || method === "editMessageText") {
    const text=request.input_message_content?.text?.text;
    if (request.input_message_content?.["@type"]!=="inputMessageText" ||
        typeof text!=="string" || !text.trim() || Array.from(text).length>4096) {
      throw new Error("Разрешени са текстови съобщения до 4096 символа.");
    }
    if (!numberId(request.chat_id)) throw new Error("Невалиден номер на разговор.");
    if (method === "editMessageText" && !numberId(request.message_id)) throw new Error("Невалидно съобщение.");
    if (method === "sendMessage" && request.options!==undefined) {
      const opts=request.options, scheduling=opts?.scheduling_state;
      if (!opts || Object.keys(opts).sort().join()!=="@type,scheduling_state" ||
          opts["@type"]!=="messageSendOptions" ||
          !scheduling || Object.keys(scheduling).sort().join()!=="@type,repeat_period,send_date" ||
          scheduling["@type"]!=="messageSchedulingStateSendAtDate" ||
          scheduling.repeat_period!==0 || !Number.isSafeInteger(scheduling.send_date) ||
          scheduling.send_date<now+60 || scheduling.send_date>now+367*86400) {
        throw new Error("Само еднократно безплатно планиране е позволено.");
      }
    }
  }
  if (method === "deleteMessages" &&
      (!numberId(request.chat_id) || !Array.isArray(request.message_ids) ||
       request.message_ids.length<1 || request.message_ids.length>100 ||
       request.message_ids.some(id=>!numberId(id)) || typeof request.revoke!=="boolean")) {
    throw new Error("Невалидно изтриване.");
  }
  if (method === "getChatHistory" || method === "getChats" || method === "loadChats") {
    if (!Number.isInteger(request.limit) || request.limit<1 || request.limit>100) {
      throw new Error("Размерът на страницата трябва да е 1–100.");
    }
  }
  if (method === "searchMessages") {
    const offset=request.offset;
    const query=request.query;
    if (typeof query!=="string" || Array.from(query.trim()).length<2 ||
        Array.from(query).length>200 || Array.from(query).some(ch=>ch.codePointAt(0)<32||ch.codePointAt(0)===127) ||
        typeof offset!=="string" || offset.length>2048 ||
        Array.from(offset).some(ch=>ch.codePointAt(0)<32||ch.codePointAt(0)===127) ||
        !Number.isInteger(request.limit) || request.limit<1 || request.limit>100 ||
        request.min_date!==0 || request.max_date!==0 ||
        Object.keys(request).some(key=>!["@type","@extra","query","offset","limit","min_date","max_date"].includes(key))) {
      throw new Error("Invalid bounded global Telegram search request");
    }
  }
  if (method === "setOption" && (
      request.name!=="online" || request.value?.["@type"]!=="optionValueBoolean" ||
      typeof request.value.value!=="boolean" ||
      Object.keys(request.value).sort().join()!=="@type,value" ||
      Object.keys(request).some(key=>!["@type","@extra","name","value"].includes(key)))) {
    throw new Error("Only online presence boolean is supported");
  }
  if (method === "activateStoryStealthMode" &&
      Object.keys(request).some(key=>key!=="@type"&&key!=="@extra")) {
    throw new Error("Story stealth takes no parameters");
  }
  if (method === "logOut" && Object.keys(request).some(key=>key!=="@type"&&key!=="@extra")) {
    throw new Error("Невалидна заявка за изход.");
  }
  return true;
}
function credentialsFromForm(args) {
  if (!args || !Number.isSafeInteger(args.apiId) || args.apiId<=0 ||
      !/^[a-f0-9]{32}$/i.test(args.apiHash||"")) {
    throw new Error("Невалидни Telegram API ID и API hash.");
  }
  // The pinned tdweb@1.8.0 worker requires query.parameters and injects its
  // virtual filesystem paths there. Modern *native* TDLib accepts flat
  // setTdlibParameters instead; do not reuse this browser-only legacy shape
  // in the Tauri/Flutter clients. Missing "parameters" crashed on iOS Safari.
  return {
    "@type":"setTdlibParameters",
    parameters:{
      api_id:args.apiId, api_hash:args.apiHash,
      use_test_dc:args.useTestDc===true,
      database_directory:"", files_directory:"",
      database_encryption_key:"",
      use_file_database:false, use_chat_info_database:false,
      use_message_database:false, use_secret_chats:false,
      system_language_code:"bg", device_model:"dyrakDGram Web",
      system_version:"Browser", application_version:"0.4.0-web-alpha"
    }
  };
}
export function createBrowserRuntime({TdClient,pickTemplate=null}) {
  if(typeof TdClient!=="function") throw new Error("TDWeb не е зареден.");
  const listeners=new Map(), lastEvent=new Map();
  let status="starting",authState=null;
  const templates=createTemplateStore();
  let templateEpoch=0, pendingImport=null, signingOut=false;
  const templatesReady=()=>status==="ready" &&
    authState==="authorizationStateReady" && !signingOut;
  function clearTemplates(){
    templateEpoch++;
    pendingImport=null;
    templates.clear();
    // Never replay prior import events into another auth session.
    lastEvent.delete("telegram:template-extension");
    emit("telegram:template-session-cleared",null);
  }
  let nextCodeType=null,codeResendAt=0,codeResendRequested=false;
  const emit=(name,payload)=>{
    lastEvent.set(name,payload);
    for(const listener of listeners.get(name)||[]) listener({payload});
  };
  const client=new TdClient({
    instanceName:"dyrakdgram-web-ephemeral-v1",
    useDatabase:false, logVerbosityLevel:0, jsLogVerbosityLevel:"error",
    onUpdate(update) {
      if (!update || typeof update["@type"]!=="string") return;
      if(update["@type"]==="updateAuthorizationState") {
        const state=update.authorization_state;
        const next=state?.["@type"]||null;
        const previous=authState;
        authState=next;
        if(next!=="authorizationStateReady") signingOut=false;
        if(previous==="authorizationStateReady" && next!==previous) clearTemplates();
        // Only server-provided next_type and timeout permit a resend.
        nextCodeType=authState==="authorizationStateWaitCode" ?
          (state?.code_info?.next_type?.["@type"]||null) : null;
        const seconds=state?.code_info?.timeout;
        codeResendAt=Date.now()+
          (Number.isInteger(seconds)&&seconds>=0 ? Math.min(seconds,3600) : 0)*1000;
        codeResendRequested=false;
        if(status==="starting") {
          status="ready";
          emit("telegram:status",status);
        }
      }
      if(update["@type"]==="updateFatalError") {
        status="error: TDWeb: "+String(update.error||"грешка на WebAssembly");
        clearTemplates();
        emit("telegram:status",status);
      }
      emit("telegram:event",update);
    }
  });
  const invoke=async (command,params={})=>{
    if(command==="telegram_status") return status;
    if(command==="telegram_profile_list") return {
      profiles:[{id:"browser-session",label:"Този браузър"}],
      selected_id:"browser-session",launched_id:"browser-session",restart_required:false
    };
    if(command==="telegram_template_extensions") {
      return templatesReady() ? templates.list() : {templates:[],plugins:[]};
    }
    if(command==="telegram_import_template_extension" && typeof pickTemplate==="function"){
      if(!templatesReady() || pendingImport) throw new Error("Template import needs an active browser session");
      if(Object.keys(params).length) throw new Error("Choose a template with the local file picker");
      const token={},epoch=templateEpoch;
      pendingImport=token;
      try{
        const file=await pickTemplate();
        if(!file) return;
        if(!templatesReady() || epoch!==templateEpoch) throw new Error("Template session ended");
        if(!Number.isSafeInteger(file.size) || file.size<1 || file.size>MAX_TEMPLATE_BYTES)
          throw new Error("Template file must fit in 32 KiB");
        const raw=new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());
        if(!templatesReady() || epoch!==templateEpoch) throw new Error("Template session ended");
        templates.add(raw);
        emit("telegram:template-extension",{ok:true});
      }finally{
        if(pendingImport===token) pendingImport=null;
      }
      return;
    }
    if(command==="telegram_set_template_extension_enabled" && typeof pickTemplate==="function"){
      if(!templatesReady() || Object.keys(params).sort().join()!=="enabled,pluginId")
        throw new Error("Invalid template extension session or action");
      templates.setEnabled(params.pluginId,params.enabled);
      return;
    }
    if(command==="telegram_configure") {
      if(authState!=="authorizationStateWaitTdlibParameters") {
        throw new Error("Telegram не очаква конфигурация.");
      }
      const config=credentialsFromForm(params);
      // TDWeb runs in the origin's local browser worker. Do not store API data.
      await client.send(config);
      return;
    }
    if(command==="telegram_send") {
      if(status!=="ready") throw new Error("TDWeb още не е готов.");
      const request=params?.request;
      validateBrowserRequest(request);
      if (request["@type"]==="requestQrCodeAuthentication" &&
          authState!=="authorizationStateWaitPhoneNumber") {
        throw new Error("QR login is available only while Telegram awaits a phone number");
      }
      if (request["@type"]==="resendAuthenticationCode" &&
          (authState!=="authorizationStateWaitCode" || !nextCodeType ||
           Date.now()<codeResendAt || codeResendRequested)) {
        throw new Error("Telegram code resend is not yet permitted");
      }
      if (request["@type"]==="resendAuthenticationCode") codeResendRequested=true;
      if (request["@type"]==="logOut") {
        signingOut=true;
        clearTemplates();
      }
      try {
        const response=await client.send({...request});
        if(response && response["@type"]!=="ok") emit("telegram:event",response);
        return;
      } catch(error) {
        if(request["@type"]==="resendAuthenticationCode") codeResendRequested=false;
        if(request["@type"]==="logOut") signingOut=false;
        // Native Tauri also surfaces TDLib errors. Do not log login fields.
        const kind=typeof error?.message==="string"?error.message:"Telegram заявката е отказана.";
        if(request["@type"]!=="checkAuthenticationPassword" &&
            request["@type"]!=="checkAuthenticationCode") {
          emit("telegram:event",{
            "@type":"error",message:String(kind).slice(0,200),
            "@extra":request["@extra"]||""
          });
        }
        throw new Error(String(kind).slice(0,200));
      }
    }
    // No native OS pickers, executable plugin loaders, profile DB switching
    // or privileged desktop Tauri commands in a normal browser.
    throw new Error("Тази функция изисква настолното приложение.");
  };
  const listen=async(name,handler)=>{
    if(typeof handler!=="function") throw new TypeError("Invalid callback");
    if(!listeners.has(name)) listeners.set(name,new Set());
    listeners.get(name).add(handler);
    if(lastEvent.has(name)) queueMicrotask(()=>{if(listeners.get(name)?.has(handler))
      handler({payload:lastEvent.get(name)});});
    return ()=>listeners.get(name)?.delete(handler);
  };
  return {tauri:{invoke},event:{listen},getStatus:()=>status};
}
