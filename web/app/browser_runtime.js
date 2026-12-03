// MIT, independently written. Browser-only adapter for official TDWeb.
// All Telegram calls run locally inside the browser TDLib WebAssembly worker.
// Never proxy Telegram credentials, messages or session state to dyrakDGram.
const METHODS = new Set([
  "getAuthorizationState", "setAuthenticationPhoneNumber",
  "checkAuthenticationCode", "resendAuthenticationCode", "checkAuthenticationPassword",
  "setAuthenticationEmailAddress", "checkAuthenticationEmailCode",
  "registerUser", "requestQrCodeAuthentication",
  "getChats", "loadChats", "getChat", "getChatHistory",
  "sendMessage", "editMessageText", "deleteMessages",
  "searchChatMessages", "searchMessages", "searchChatsOnServer", "getMessageProperties",
  "addMessageReaction", "removeMessageReaction", "forwardMessages",
  "viewMessages", "getMe", "getChatFolders", "createPrivateChat",
  "toggleChatIsPinned", "toggleChatIsMarkedAsUnread", "setChatNotificationSettings",
  "sendChatAction", "setChatDraftMessage", "addChatToList", "searchPublicChat",
  "getForumTopics", "joinChat", "leaveChat",
  "logOut", "setOption", "activateStoryStealthMode",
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
    if (method === "sendMessage" && request.message_thread_id !== undefined &&
        (!Number.isSafeInteger(request.message_thread_id) || request.message_thread_id < 0)) {
      throw new Error("Невалидна тема.");
    }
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
  if (method === "getChatFolders" &&
      Object.keys(request).some(key=>key!=="@type"&&key!=="@extra")) {
    throw new Error("Папките нямат допълнителни параметри.");
  }
  if (method === "createPrivateChat") {
    if (!numberId(request.user_id) || request.user_id < 0 || request.force !== false ||
        Object.keys(request).some(key=>!["@type","@extra","user_id","force"].includes(key))) {
      throw new Error("Отварянето на личен разговор не може да бъде принудено.");
    }
  }
  if (method === "toggleChatIsPinned" || method === "toggleChatIsMarkedAsUnread") {
    if (!numberId(request.chat_id)) throw new Error("Невалиден номер на разговор.");
  }
  if (method === "toggleChatIsPinned") {
    const list = request.chat_list;
    const kind = list?.["@type"];
    const folderOk = kind === "chatListFolder" && Number.isInteger(list.chat_folder_id) &&
      list.chat_folder_id >= 1 && list.chat_folder_id <= 1000 &&
      Object.keys(list).length === 2;
    const plainOk = (kind === "chatListMain" || kind === "chatListArchive") &&
      Object.keys(list||{}).length === 1;
    if ((typeof request.is_pinned !== "boolean") || (!folderOk && !plainOk) ||
        Object.keys(request).some(key=>!["@type","@extra","chat_list","chat_id","is_pinned"].includes(key))) {
      throw new Error("Невалидно закачане на разговор.");
    }
  }
  if (method === "toggleChatIsMarkedAsUnread") {
    if (typeof request.is_marked_as_unread !== "boolean" ||
        Object.keys(request).some(key=>!["@type","@extra","chat_id","is_marked_as_unread"].includes(key))) {
      throw new Error("Невалиден непрочетен флаг.");
    }
  }
  if (method === "setChatNotificationSettings") {
    const settings = request.notification_settings;
    const mute = settings?.mute_for;
    if (!numberId(request.chat_id) || settings?.["@type"] !== "chatNotificationSettings" ||
        (mute !== 0 && mute !== 365*86400) ||
        settings.use_default_mute_for !== false || settings.use_default_sound !== true ||
        settings.use_default_show_preview !== true || settings.show_preview !== false ||
        settings.sound_id !== 0 ||
        Object.keys(request).some(key=>!["@type","@extra","chat_id","notification_settings"].includes(key))) {
      throw new Error("Разрешена е само промяна на заглушаването.");
    }
  }
  if (method === "sendChatAction") {
    const kind = request.action?.["@type"];
    if (!numberId(request.chat_id) || !Number.isSafeInteger(request.message_thread_id) || request.message_thread_id < 0 ||
        !request.action || Object.keys(request.action).length !== 1 ||
        (kind !== "chatActionTyping" && kind !== "chatActionCancel") ||
        Object.keys(request).some(key=>!["@type","@extra","chat_id","message_thread_id","action"].includes(key))) {
      throw new Error("Разрешено е само „пише…“ или отказ.");
    }
  }
  if (method === "setChatDraftMessage") {
    const draft = request.draft_message;
    const text = draft?.input_message_text?.text?.text;
    const badText = typeof text === "string" && [...text].some((ch) => {
      const code = ch.codePointAt(0);
      return (code < 32 && code !== 9 && code !== 10) || code === 127;
    });
    const filled = draft && draft["@type"] === "draftMessage" &&
      Object.keys(draft).sort().join() === "@type,date,input_message_text" &&
      Number.isSafeInteger(draft.date) && draft.date >= now - 300 && draft.date <= now + 30 &&
      draft.input_message_text?.["@type"] === "inputMessageText" &&
      Object.keys(draft.input_message_text).sort().join() === "@type,text" &&
      draft.input_message_text.text?.["@type"] === "formattedText" &&
      Array.isArray(draft.input_message_text.text.entities) &&
      draft.input_message_text.text.entities.length === 0 &&
      typeof text === "string" && text.trim() && [...text].length <= 4096 && !badText;
    if (!numberId(request.chat_id) || !Number.isSafeInteger(request.message_thread_id) || request.message_thread_id < 0 ||
        (draft !== null && !filled) ||
        Object.keys(request).some(key=>!["@type","@extra","chat_id","message_thread_id","draft_message"].includes(key))) {
      throw new Error("Черновата може да е само текст за този акаунт.");
    }
  }
  if (method === "addChatToList") {
    const kind = request.chat_list?.["@type"];
    if (!numberId(request.chat_id) || (kind !== "chatListMain" && kind !== "chatListArchive") ||
        Object.keys(request.chat_list || {}).length !== 1 ||
        Object.keys(request).some(key=>!["@type","@extra","chat_id","chat_list"].includes(key))) {
      throw new Error("Разговорът може да се мести само между основни и архив.");
    }
  }
  if (method === "searchPublicChat") {
    if (typeof request.username !== "string" || !/^[A-Za-z][A-Za-z0-9_]{3,30}[A-Za-z0-9]$/.test(request.username) ||
        Object.keys(request).some(key=>!["@type","@extra","username"].includes(key))) {
      throw new Error("Невалидно публично име.");
    }
  }
  if (method === "getForumTopics") {
    if (!numberId(request.chat_id) || request.query !== "" || request.offset_date !== 0 ||
        request.offset_message_id !== 0 || request.offset_message_thread_id !== 0 ||
        !Number.isInteger(request.limit) || request.limit < 1 || request.limit > 20 ||
        Object.keys(request).some(key=>!["@type","@extra","chat_id","query","offset_date","offset_message_id","offset_message_thread_id","limit"].includes(key))) {
      throw new Error("Темите са само в групи с форум.");
    }
  }
  if ((method === "joinChat" || method === "leaveChat") &&
      (!numberId(request.chat_id) || Object.keys(request).some(key=>!["@type","@extra","chat_id"].includes(key)))) {
    throw new Error("Невалидна заявка за членство.");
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
export function createBrowserRuntime({TdClient}) {
  if(typeof TdClient!=="function") throw new Error("TDWeb не е зареден.");
  const listeners=new Map(), lastEvent=new Map();
  let status="starting",authState=null;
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
        authState=state?.["@type"]||null;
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
    if(command==="telegram_template_extensions") return {templates:[],plugins:[]};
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
      try {
        const response=await client.send({...request});
        if(response && response["@type"]!=="ok") emit("telegram:event",response);
        return;
      } catch(error) {
        if(request["@type"]==="resendAuthenticationCode") codeResendRequested=false;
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
