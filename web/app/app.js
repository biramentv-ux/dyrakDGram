// Real Telegram state only. No demo chats. User strings use textContent.
const $ = (id) => document.getElementById(id);
const tr = (value, values) => window.DyrakI18n?.t(value, values) ?? value;
// Native Tauri and TDWeb browser mode share one controlled command contract.
const bridge = window.__TAURI__ || window.DyrakWebRuntime;
const invoke = bridge?.tauri?.invoke;
const listen = bridge?.event?.listen;
const chats = new Map();
const messages = new Map();
const history = new Map();
const drafts = new Map();
const files = new Map();
let activeChat = null;
let listMode = "main";
let folderId = 0;
let activeThreadId = 0;
let topicCache = [];
let draftTimer = 0;
let typingTimer = 0;
let typingActive = false;
let typingClearTimer = 0;
let searchTerm = "";
const serverChatIds = new Set();
let serverChatSequence = 0;
let replyTo = null;
let forwardSelection = null;
let searchSequence = 0;
let globalSearchEpoch=0;
let globalSearchPending=false;
let globalSearchCursor="";
let globalSearchQuery="";
const globalSearchMessageIds=new Set();
let pendingGlobalOpen=null;
const HISTORY_SIZE = 40;
let loginMethod = null;
let currentState = "";
// Recovery may read the selected authorized non-protected chat only.
// No credentials, full chat map or raw TDLib client are exported.
window.DyrakRecoveryContext=Object.freeze({
 selectedChatId:()=>activeChat,
 isAuthorized:()=>currentState==="authorizationStateReady" && !profileSwitchPending,
 isRestricted:()=>{
   const chat=chats.get(activeChat);
   return !chat || chat.has_protected_content === true ||
     chat.type?.["@type"]==="chatTypeSecret";
 }
});
// Narrow first-party bridge for stage-one built-ins; no TDLib commands or direct sends.
function builtinChatAvailable() {
  const chat=chats.get(activeChat);
  return currentState==="authorizationStateReady" && !profileSwitchPending &&
    !streamerMode && chat && activeChat!==null &&
    chat.has_protected_content!==true &&
    chat.type?.["@type"]!=="chatTypeSecret";
}
window.DyrakBuiltInContext=Object.freeze({
  available:()=>Boolean(builtinChatAvailable()),
  loadedTextMessages:()=>{
    if(!builtinChatAvailable())return [];
    return [...(messages.get(activeChat)?.values()||[])]
      .filter(m=>m?.content?.["@type"]==="messageText" &&
        m.can_be_saved!==false && m.is_secret!==true &&
        (Number.isSafeInteger(m.id)&&m.id>0 ||
         typeof m.id==="string"&&/^[1-9][0-9]{0,18}$/u.test(m.id)))
      .sort((a,b)=>(a.date||0)-(b.date||0)||String(a.id).localeCompare(String(b.id))).slice(-500)
      .map(m=>({id:m.id,text:String(m.content.text?.text||"").slice(0,4096),
        date:Number.isSafeInteger(m.date)?m.date:0,is_outgoing:m.is_outgoing===true}));
  },
  appendDraftText:(text)=>{
    if(!builtinChatAvailable()||typeof text!=="string"||!text ||
      /[\u0000-\u0008\u000b-\u001f\u007f]/.test(text))return false;
    const field=$("message");
    if(field.disabled)return false;
    const prior=field.value;
    const next=prior+(prior&&!/\s$/u.test(prior)?" ":"")+text;
    if(Array.from(next).length>4096)return false;
    field.value=next;
    drafts.set(activeChat,next);
    updateCharacterCounter();
    field.focus?.();
    return true;
  },
  // These actions proxy existing, independently guarded first-party controls;
  // the ten-pack never receives a generic TDLib request capability.
  toggleBrowserNotifications:()=>{
    if(!builtinChatAvailable())return false;
    const field=$("desktop-notifications");
    field.checked=!field.checked;
    field.dispatchEvent(new Event("change",{bubbles:true}));
    return true; // Actual OS/browser permission is checked by existing handler.
  },
  toggleCurrentMute:()=>{
    if(!builtinChatAvailable() || $("mute-chat").disabled)return false;
    $("mute-chat").click();
    return true;
  },
  openSaved:()=>{
    if(!builtinChatAvailable())return false;
    openSavedMessages().catch(()=>toast(tr("Неуспешно отваряне на Запазени съобщения.")));
    return true;
  },
  visibleMessageCount:()=>{
    if(!builtinChatAvailable())return 0;
    return Math.min(500,document.querySelectorAll("#messages .bubble").length);
  }
});
// Explicit user choice only; never persist credentials or generate QR tokens.
let preferredAuthMethod = "phone";
let qrAutoAttempted = false;
let toastTimer = null;
let profileSwitchPending = false;
let streamerMode = false;
let unreadFilter = false;
let confirmBeforeSend = false;
let warnSensitiveDrafts = false;
const ghostArchive = window.DyrakEncryptedGhostArchive?.createEncryptedArchive();
let ghostAccountId = null;
let ghostAuthEpoch = 0;
const ghostJournal = window.DyrakGhostJournal?.createSessionJournal({
  onCapture(record) {
    if (!ghostArchive?.unlocked) return;
    ghostArchive.append(record).then(() => refreshGhostJournal()).catch(() => {
      toast("Криптираният архив не можа да бъде записан.");
    });
  }
});
function updateGhostCapture() {
  ghostJournal?.setEnabled($("archive-deleted").checked || ghostArchive?.unlocked === true);
}
function refreshEncryptedArchive() {
  const list = $("ghost-encrypted-list");
  list.replaceChildren();
  const locked = !ghostArchive?.unlocked;
  const entries = !locked && activeChat != null ? ghostArchive.list(activeChat) : [];
  const status = document.createElement("p");
  status.textContent = locked
    ? "Архивът е заключен. Паролата не се запазва."
    : "Отключен криптиран архив · " + ghostArchive.size + " текста.";
  list.append(status);
  for (const entry of entries) {
    const item = document.createElement("div");
    item.className = "ghost-journal-entry";
    const meta = document.createElement("small");
    meta.textContent = (entry.kind === "deleted" ? tr("Изтрито") : tr("Редактирано")) +
      " · " + new Date(entry.savedAt).toLocaleString();
    const body = document.createElement("div");
    body.textContent = streamerMode ? tr("Съобщението е скрито") : entry.text;
    item.append(meta,body);
    list.append(item);
  }
  $("ghost-archive-unlock").disabled = locked === false || ghostAccountId === null;
  $("ghost-archive-lock").disabled = locked;
  $("ghost-archive-clear").disabled = locked || ghostArchive.size === 0;
}
function refreshGhostJournal() {
  const list = $("ghost-journal-list");
  if (!list || !ghostJournal) return;
  list.replaceChildren();
  const entries = activeChat == null ? [] : ghostJournal.list(activeChat);
  if (entries.length === 0) {
    const empty = document.createElement("p");
    empty.textContent = tr("Няма запазени текстове в този разговор.");
    list.append(empty);
  }
  for (const entry of entries) {
    const item = document.createElement("div");
    item.className = "ghost-journal-entry";
    const meta = document.createElement("small");
    meta.textContent = (entry.kind === "deleted" ? tr("Изтрито") : tr("Редактирано")) +
      " · " + new Date(entry.savedAt).toLocaleString();
    const body = document.createElement("div");
    body.textContent = streamerMode ? tr("Съобщението е скрито") : entry.text;
    item.append(meta,body);
    list.append(item);
  }
  $("ghost-journal-clear").disabled = ghostJournal.size === 0;
  refreshEncryptedArchive();
}
function purgeGhostJournal() {
  ghostArchive?.lock();
  ghostAccountId = null;
  ghostAuthEpoch++;
  $("ghost-archive-passphrase").value = "";
  ghostJournal?.setEnabled(false);
  $("archive-deleted").checked = false;
  $("ghost-mode").checked = false;
  $("disable-read-receipts").checked = false;
  refreshGhostJournal();
  clearPythonPreview();
}

function community() {
  return window.DyrakCommunityFeatures;
}
function requireSensitiveDraftConsent(value) {
  if (!warnSensitiveDrafts || !window.DyrakSensitiveTextGuard?.flagged(value)) return true;
  return confirm(tr("Възможна парола или API ключ. Наистина ли искаш да изпратиш този текст? Не споделяй тайни с непознати."));
}
function updateCharacterCounter() {
  const value = $("message").value || "";
  const count = community()?.characterCount(value) ?? Array.from(value).length;
  $("compose-counter").textContent = count + "/4096";
}
function refreshPrivacyRendering() {
  const query = $("search-query");
  if (streamerMode) {
    resetGlobalSearch(false);
    $("global-search-query").disabled=true;
    $("global-search-submit").disabled=true;
    clearPythonPreview();
    clearMessageSearch();
    query.disabled = $("search-submit").disabled = true;
    $("search-clear").disabled = true;
    $("forward-panel").hidden = true;
  } else {
    $("global-search-query").disabled=currentState!=="authorizationStateReady";
    $("global-search-submit").disabled=currentState!=="authorizationStateReady";
    if (activeChat !== null) {
      query.disabled = $("search-submit").disabled = $("search-clear").disabled = false;
    }
  }
  $("message").type = streamerMode ? "password" : "text";
  $("message").autocomplete = "off";
  renderChats();
  renderMessages();
  showReply();
  refreshGhostJournal();
  const chat = chats.get(activeChat);
  $("chat-title").textContent = streamerMode ? tr("Разговор (скрит)") :
    (chat?.title || tr("Избери разговор"));
}
function changeStreamerMode() {
  streamerMode = $("streamer-mode").checked === true;
  // Mask local user profile labels too; original names are restored via backend.
  const picker = $("profile-picker");
  if (streamerMode) {
    for (const option of picker.children) option.textContent = tr("Telegram акаунт");
  } else {
    refreshProfiles().catch(() => {});
  }
  refreshPrivacyRendering();
  window.DyrakBuiltInPlugins?.noteChatChange();
  window.DyrakTenPack?.noteChatChange();
    window.DyrakStage4?.noteChatChange();
    window.DyrakStage5?.noteChatChange();
}

function toast(value) {
  $("notice").textContent = tr(String(value));
  $("notice").classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("notice").classList.remove("visible"), 5000);
}

async function request(method, args = {}, extra = "") {
  if (profileSwitchPending) throw new Error(tr("Изчакай рестартиране след смяна на Telegram профила."));
  const payload = { "@type": method, ...args };
  if (extra) payload["@extra"] = extra;
  await invoke("telegram_send", { request: payload });
}


function renderProfiles(registry) {
  const select = $("profile-picker");
  select.replaceChildren();
  const profiles = registry?.profiles || [];
  for (const profile of profiles) {
    if (!profile?.id || !profile?.label) continue;
    const option = document.createElement("option");
    option.value = String(profile.id);
    option.textContent = streamerMode ? tr("Telegram акаунт") : String(profile.label);
    select.append(option);
  }
  select.value = String(registry?.selected_id || registry?.launched_id || "primary");
  select.disabled = profiles.length === 0;
  $("profile-switch").disabled = profiles.length === 0;
  $("profile-create").disabled = profiles.length >= 16;
}

async function refreshProfiles() {
  const state = await invoke("telegram_profile_list");
  renderProfiles(state);
  if (state?.restart_required) {
    purgeGhostJournal();
    renderPythonPlugins([]);
    window.DyrakSignedPlugins?.reset();
    // This process is still bound to the previous TDLib session.
    profileSwitchPending = true;
    renderTemplates([]);
    window.DyrakBuiltInPlugins?.reset();
    window.DyrakTenPack?.reset();
    window.DyrakStage4?.reset();
    window.DyrakStage5?.reset();
    renderPluginManager([]);
    renderForeignPlugins([]);
    $("foreign-plugin-import").disabled=true;
    $("template-import").disabled = true;
    authorization("authorizationStateWaitTdlibParameters");
    $("setup").hidden = true;
    $("login").hidden = true;
    $("status").textContent = tr("Смени профила чрез рестартиране");
  }
}

async function activateProfile(profileId) {
  if (!profileId) return;
  const result = await invoke("telegram_profile_select", { profileId });
  if (!result?.restart_required) {
    await refreshProfiles();
    return;
  }
  // The native session remains the previous account until process restart.
  purgeGhostJournal();
  window.DyrakSignedPlugins?.reset();
  profileSwitchPending = true;
  window.DyrakBuiltInPlugins?.reset();
    window.DyrakTenPack?.reset();
    window.DyrakStage4?.reset();
    window.DyrakStage5?.reset();
  renderTemplates([]);
  renderPluginManager([]);
  $("template-import").disabled = true;
  authorization("authorizationStateWaitTdlibParameters");
  $("setup").hidden = true;
  $("login").hidden = true;
  $("profile-switch").disabled = true;
  $("profile-create").disabled = true;
  $("profile-picker").disabled = true;
  $("status").textContent = tr("Смяна на Telegram акаунта…");
  try {
    if (typeof window.__TAURI__?.process?.relaunch !== "function") {
      throw new Error("Relaunch API is unavailable");
    }
    await window.__TAURI__.process.relaunch();
  } catch (error) {
    toast(tr("Профилът е избран. Затвори и отвори приложението отново, за да завършиш превключването."));
  }
}

async function createProfile() {
  const input = prompt(tr("Име на нов локален Telegram профил (не се запазват пароли):"), "");
  if (input == null) return;
  const label = input.trim();
  if (!label || [...label].length > 48) {
    toast(tr("Въведи име от 1 до 48 символа."));
    return;
  }
  try {
    const profile = await invoke("telegram_profile_create", { label });
    await refreshProfiles();
    await activateProfile(profile.id);
  } catch (error) { toast(tr("Профил: ") + String(error)); }
}


let templateExtensions = [];
const pluginRegistry = new Map();


/* A genuine .plugin/.elyx/.eaf inspector, NOT a Python executor.
 * Quarantined bytes are never exposed to Telegram/TDLib or loaded as code. */
const foreignRegistry=new Map();
function renderForeignPlugins(entries){
  foreignRegistry.clear();
  const selector=$("foreign-plugin-choice");
  selector.replaceChildren();
  for(const item of Array.isArray(entries)?entries:[]){
    if(!item?.sha256 || item.execution_permitted!==false ||
       item.status!=="quarantined") continue;
    foreignRegistry.set(String(item.sha256),item);
    const option=document.createElement("option");
    option.value=String(item.sha256);
    option.textContent=String(item.name||item.id)+" (."+String(item.format||"unknown")+")";
    selector.append(option);
  }
  selector.disabled=foreignRegistry.size===0||profileSwitchPending;
  if(foreignRegistry.size) selector.value=foreignRegistry.keys().next().value;
  updateForeignSelected();
}
function updateForeignSelected(){
  const entry=foreignRegistry.get($("foreign-plugin-choice").value);
  $("foreign-plugin-remove").disabled=!entry||profileSwitchPending;
  $("foreign-plugin-details").textContent=entry
    ? String(entry.id)+" · v"+String(entry.version)+" · SHA256: "+String(entry.sha256)+
      tr(" · КАРАНТИНА, изпълнение: ЗАБРАНЕНО")
    : tr("Няма импортирани изпълними пакети.");
}
async function refreshForeignPlugins(){
  if(profileSwitchPending||!window.__TAURI__?.tauri?.invoke) return;
  const entries=await invoke("telegram_foreign_plugin_list");
  renderForeignPlugins(entries);
}
async function removeForeignPlugin(){
  if(profileSwitchPending) return;
  const target=foreignRegistry.get($("foreign-plugin-choice").value);
  if(!target || !confirm(tr("Да изтрия този карантинен пакет без изпълнение?"))) return;
  try{
    await invoke("telegram_foreign_plugin_remove",{sha256:target.sha256});
    await refreshForeignPlugins();
  }catch(err){toast(tr("Карантина: ")+String(err));}
}

// Native-only, user-authored restricted Python AST plugins.
// No Telegram credentials or history are passed. No automatic sending.
const pythonPlugins = new Map();
let pythonDraftPreview = null;
let pythonRequestEpoch = 0;
function clearPythonPreview() {
  pythonRequestEpoch++;
  pythonDraftPreview = null;
  $("python-plugin-preview").value = "";
  $("python-plugin-insert").disabled = true;
}
function selectedPythonPlugin() {
  return pythonPlugins.get($("python-plugin-choice").value);
}
function updatePythonSelected() {
  const plugin = selectedPythonPlugin();
  const available = !!plugin && !profileSwitchPending &&
    currentState === "authorizationStateReady" && !!window.__TAURI__?.tauri?.invoke;
  $("python-plugin-grant").disabled = !available;
  $("python-plugin-run").disabled = !available || !plugin?.enabled ||
    streamerMode || activeChat == null;
  $("python-plugin-remove").disabled = !available;
  $("python-plugin-grant").textContent = plugin?.enabled
    ? tr("Отнеми правото за обработка") : tr("Разреши локална обработка на текст");
  $("python-plugin-details").textContent = plugin
    ? plugin.name + " · " + plugin.id + " · v" + plugin.version +
      " · SHA-256: " + plugin.sha256 +
      " · " + (plugin.enabled ? tr("Разрешен") : tr("Забранен"))
    : tr("Няма инсталирани Python плъгини.");
}
function renderPythonPlugins(items) {
  pythonPlugins.clear();
  const choice = $("python-plugin-choice");
  choice.replaceChildren();
  for (const p of Array.isArray(items) ? items : []) {
    if (!/^[0-9a-f]{64}$/.test(p?.sha256 || "") ||
      p.capability !== "text.transform_local" ||
      p.runtime !== "restricted_python_ast") continue;
    const plugin = { sha256:p.sha256, id:String(p.id), name:String(p.name),
      version:String(p.version), enabled:p.enabled === true };
    pythonPlugins.set(plugin.sha256,plugin);
    const option=document.createElement("option");
    option.value=plugin.sha256;
    option.textContent=(plugin.enabled?"✓ ":"⏸ ")+plugin.name;
    choice.append(option);
  }
  choice.disabled = pythonPlugins.size === 0;
  if (pythonPlugins.size) choice.value = pythonPlugins.keys().next().value;
  clearPythonPreview();
  updatePythonSelected();
}
async function refreshPythonPlugins() {
  if (profileSwitchPending || !window.__TAURI__?.tauri?.invoke) return;
  const records = await invoke("telegram_python_plugin_list");
  renderPythonPlugins(records);
}
async function grantPythonPlugin() {
  const plugin=selectedPythonPlugin();
  if (!plugin || profileSwitchPending || currentState !== "authorizationStateReady") return;
  const enable = !plugin.enabled;
  if (enable && !confirm(tr(
    "Разрешаваш само ръчно стартирана локална текстова обработка. Плъгинът ще получава избраната чернова, но не Telegram API. Продължи?"
  ))) return;
  clearPythonPreview();
  try {
    await invoke("telegram_python_plugin_grant",{sha256:plugin.sha256,enabled:enable});
    await refreshPythonPlugins();
    $("python-plugin-status").textContent = enable
      ? tr("Python плъгинът е разрешен за локален текст.")
      : tr("Разрешението за Python плъгина е отнето.");
  } catch (_) { $("python-plugin-status").textContent = tr("Грешка при промяна на разрешението."); }
}
async function removePythonPlugin() {
  const plugin=selectedPythonPlugin();
  if (!plugin || profileSwitchPending ||
    !confirm(tr("Да изтрия този Python плъгин и разрешението му?"))) return;
  clearPythonPreview();
  try {
    await invoke("telegram_python_plugin_remove",{sha256:plugin.sha256});
    await refreshPythonPlugins();
    $("python-plugin-status").textContent = tr("Python плъгинът е премахнат.");
  } catch (_) { $("python-plugin-status").textContent = tr("Неуспешно премахване на Python плъгина."); }
}
async function runPythonPlugin() {
  const plugin=selectedPythonPlugin();
  if (!plugin?.enabled || streamerMode || activeChat == null || profileSwitchPending ||
    currentState !== "authorizationStateReady") return;
  const input=$("message").value;
  if (!input.trim() || Array.from(input).length>1024 || new TextEncoder().encode(input).length>4096) {
    $("python-plugin-status").textContent = tr("Въведи чернова от 1 до 1024 символа.");
    return;
  }
  if (!confirm(tr(
    "Избраният Python плъгин ще обработи само текущата чернова. Резултатът няма да се изпрати автоматично. Продължи?"
  ))) return;
  clearPythonPreview();
  const epoch=pythonRequestEpoch, selectedChat=activeChat;
  $("python-plugin-run").disabled=true;
  try {
    const result=await invoke("telegram_python_plugin_run",{sha256:plugin.sha256,text:input});
    if (epoch!==pythonRequestEpoch || selectedChat!==activeChat || profileSwitchPending ||
      currentState!=="authorizationStateReady" || streamerMode ||
      !selectedPythonPlugin()?.enabled || selectedPythonPlugin()?.sha256!==plugin.sha256) return;
    if (result?.sha256!==plugin.sha256 || typeof result.text!=="string" ||
        Array.from(result.text).length>4096) throw Error("Unexpected plugin response");
    pythonDraftPreview={text:result.text,input,chatId:selectedChat,hash:plugin.sha256};
    $("python-plugin-preview").value=result.text;
    $("python-plugin-insert").disabled=false;
    $("python-plugin-status").textContent=tr("Провери резултата преди да го вмъкнеш. Изпращането е ръчно.");
  } catch (_) {
    $("python-plugin-status").textContent=tr("Python плъгинът отказа обработката.");
  } finally { updatePythonSelected(); }
}
function insertPythonPreview() {
  const item=pythonDraftPreview;
  if (!item || activeChat!==item.chatId || streamerMode || profileSwitchPending ||
    currentState!=="authorizationStateReady" || $("message").value!==item.input ||
    !selectedPythonPlugin()?.enabled || selectedPythonPlugin()?.sha256!==item.hash) {
    clearPythonPreview();
    return;
  }
  $("message").value=item.text;
  drafts.set(activeChat,item.text);
  updateCharacterCounter();
  clearPythonPreview();
}

function renderPluginManager(entries) {
  pluginRegistry.clear();
  const choice = $("plugin-manager-choice");
  choice.replaceChildren();
  for (const plugin of Array.isArray(entries) ? entries : []) {
    if (!plugin?.id || !plugin?.name) continue;
    const info = { id: String(plugin.id), name: String(plugin.name), enabled: plugin.enabled === true };
    pluginRegistry.set(info.id, info);
    const option = document.createElement("option");
    option.value = info.id;
    option.textContent = (info.enabled ? "✓ " : "⏸ ") + info.name;
    choice.append(option);
  }
  choice.disabled = pluginRegistry.size === 0 || profileSwitchPending;
  if (pluginRegistry.size) choice.value = pluginRegistry.keys().next().value;
  updatePluginToggle();
}

function updatePluginToggle() {
  const info = pluginRegistry.get($("plugin-manager-choice").value);
  $("plugin-toggle").disabled = !info || profileSwitchPending;
  $("plugin-toggle").textContent = info?.enabled ? tr("Изключи плъгина") : tr("Включи плъгина");
}

async function togglePlugin() {
  if (profileSwitchPending) return;
  const plugin = pluginRegistry.get($("plugin-manager-choice").value);
  if (!plugin) return;
  $("plugin-toggle").disabled = true;
  try {
    await invoke("telegram_set_template_extension_enabled", {
      pluginId: plugin.id,
      enabled: !plugin.enabled
    });
    await refreshTemplates();
  } catch (error) {
    toast(tr("Плъгин: ") + String(error));
    updatePluginToggle();
  }
}


function renderTemplates(entries) {
  templateExtensions = Array.isArray(entries) ? entries : [];
  const dropdown = $("template-choice");
  dropdown.replaceChildren();
  for (let i = 0; i < templateExtensions.length; i++) {
    const template = templateExtensions[i];
    const option = document.createElement("option");
    option.value = String(i);
    option.textContent = String(template.plugin_name || tr("Шаблони")) + ": " + String(template.label || tr("Съобщение"));
    dropdown.append(option);
  }
  dropdown.disabled = templateExtensions.length === 0;
  $("template-insert").disabled = templateExtensions.length === 0;
  if (templateExtensions.length) dropdown.value = "0";
}

async function refreshTemplates() {
  if (profileSwitchPending) return;
  const response = await invoke("telegram_template_extensions");
  if (!profileSwitchPending) {
    renderTemplates(response?.templates || []);
    renderPluginManager(response?.plugins || []);
  }
}

function insertTemplate() {
  if (profileSwitchPending) return;
  if (activeChat === null) {
    toast(tr("Избери разговор, преди да използваш шаблон."));
    return;
  }
  const index = Number($("template-choice").value);
  if (!Number.isSafeInteger(index) || index < 0 || index >= templateExtensions.length) return;
  const template = templateExtensions[index];
  if (typeof template.text !== "string" || template.text.length > 4096) {
    toast(tr("Невалиден шаблон."));
    return;
  }
  // This is inert text, not HTML and not an automatic Telegram send.
  $("message").value = template.text;
  updateCharacterCounter();
  drafts.set(activeChat, template.text);
  $("message").focus?.();
  toast(tr("Шаблонът е вмъкнат. Провери го преди изпращане."));
}


/* First-party offline-only security laboratory. Never routes synthetic events
 * to telegram_send, TDLib, a real bot or any imported extension code. */
let starsLab = null;
function showStarsLab() {
  const provider = window.DyrakStarsLab;
  if (!provider || typeof provider.createLab !== "function") {
    toast(tr("Локалната платежна лаборатория не е заредена."));
    return;
  }
  starsLab = provider.createLab();
  $("stars-lab-panel").hidden = false;
  renderStarsLab();
}
function renderStarsLab() {
  if (!starsLab) return;
  const snapshot = starsLab.snapshot();
  $("stars-lab-status").textContent = snapshot.simulated_content_unlocked
    ? tr("САМО ТЕСТ: локално съдържание отключено след синтетично successful_payment.")
    : tr("САМО ТЕСТ: съдържанието остава заключено. Клиентският резултат не е плащане.");
  $("stars-lab-count").textContent =
    tr("Изпълнени тестови доставки: ") + snapshot.simulated_deliveries;
  const log = $("stars-lab-log");
  log.replaceChildren();
  for (const record of snapshot.log) {
    const item = document.createElement("li");
    item.textContent = record.event + ": " + record.detail;
    log.append(item);
  }
}
function starsLabScenario(key) {
  if (!starsLab) return;
  const event = window.DyrakStarsLab?.scenarios?.[key];
  if (typeof event !== "string") return;
  starsLab.dispatch(event);
  renderStarsLab();
}

function runtimeStatus(value) {
  $("status").textContent = value === "ready" ? tr("TDLib е зареден") : value;
  if (value.startsWith("error:")) {
    $("welcome").hidden = false;
    $("messenger").hidden = true;
    $("error").hidden = false;
    $("error").textContent = value.slice(6);
  }
}

const formStates = {
  authorizationStateWaitPhoneNumber: [tr("Вход с телефон"), tr("Въведи номер с международен код. Telegram определя дали кодът ще пристигне чрез SMS или друг метод."), tr("Телефонен номер"), "tel", "setAuthenticationPhoneNumber"],
  authorizationStateWaitCode: [tr("Потвърждение"), tr("Въведи Telegram кода."), tr("Код"), "text", "checkAuthenticationCode"],
  authorizationStateWaitPassword: [tr("Двустепенна защита"), tr("Въведи Telegram 2FA паролата."), tr("Парола"), "password", "checkAuthenticationPassword"],
  authorizationStateWaitEmailAddress: [tr("Имейл"), tr("Въведи имейла, поискан от Telegram."), tr("Имейл"), "email", "setAuthenticationEmailAddress"],
  authorizationStateWaitEmailCode: [tr("Имейл код"), tr("Въведи кода от имейла."), tr("Код"), "text", "checkAuthenticationEmailCode"]
};

// Telegram decides how to deliver login codes. Never pretend SMS is guaranteed.
const codeChannels=Object.freeze({
  authenticationCodeTypeTelegramMessage:"Telegram",
  authenticationCodeTypeSms:"SMS",
  authenticationCodeTypeSmsWord:"SMS",
  authenticationCodeTypeSmsPhrase:"SMS",
  authenticationCodeTypeCall:"телефонно обаждане",
  authenticationCodeTypeFlashCall:"телефонно обаждане",
  authenticationCodeTypeMissedCall:"пропуснато обаждане",
  authenticationCodeTypeFragment:"Fragment",
  authenticationCodeTypeFirebaseAndroid:"SMS",
  authenticationCodeTypeFirebaseIos:"SMS",
});
const numericCodeTypes=new Set([
  "authenticationCodeTypeSms","authenticationCodeTypeTelegramMessage",
  "authenticationCodeTypeCall","authenticationCodeTypeMissedCall"
]);
let nextCodeChannel=null,codeResendDeadline=0,codeResendRequested=false,codeResendTimer=null;
function clearCodeDelivery() {
  clearTimeout(codeResendTimer);
  codeResendTimer=null;
  nextCodeChannel=null;
  codeResendDeadline=0;
  codeResendRequested=false;
  $("auth-code-delivery").hidden=true;
  $("auth-code-channel").textContent="";
  $("auth-code-next").textContent="";
  $("auth-code-resend").disabled=true;
  $("auth-code-resend").textContent=tr("Изпрати код отново");
}
function refreshCodeResend() {
  clearTimeout(codeResendTimer);
  codeResendTimer=null;
  const button=$("auth-code-resend");
  const seconds=Math.max(0,Math.ceil((codeResendDeadline-Date.now())/1000));
  button.disabled=currentState!=="authorizationStateWaitCode" ||
    !nextCodeChannel || seconds>0 || codeResendRequested || profileSwitchPending;
  button.textContent=seconds>0 && nextCodeChannel
    ? tr("Повторно изпращане след {seconds} сек.",{seconds})
    : tr("Изпрати код отново");
  if (currentState==="authorizationStateWaitCode" && nextCodeChannel && seconds>0) {
    codeResendTimer=setTimeout(refreshCodeResend,1000);
  }
}
function showCodeDelivery(details) {
  $("auth-code-delivery").hidden=false;
  const info=details?.code_info;
  const kind=info?.type?.["@type"]||"";
  const current=codeChannels[kind];
  $("auth-code-channel").textContent=current
    ? tr("Telegram изпрати код чрез {channel}.",{channel:tr(current)})
    : tr("Въведи кода за вход, изпратен от Telegram.");
  const next=info?.next_type?.["@type"];
  nextCodeChannel=typeof next==="string" && Object.hasOwn(codeChannels,next)
    ? next : null;
  const timeout=info?.timeout;
  codeResendDeadline=Date.now()+
    (Number.isInteger(timeout) && timeout>=0 ? Math.min(timeout,3600) : 0)*1000;
  codeResendRequested=false;
  $("auth-code-next").textContent=nextCodeChannel
    ? tr("Следващ възможен метод: {channel}.",{channel:tr(codeChannels[nextCodeChannel])})
    : tr("Telegram не е разрешил повторно изпращане на код.");
  $("auth-value").inputMode=numericCodeTypes.has(kind)?"numeric":"text";
  $("auth-value").autocomplete="one-time-code";
  refreshCodeResend();
}
async function resendAuthCode() {
  if(currentState!=="authorizationStateWaitCode" || !nextCodeChannel ||
      codeResendRequested || Date.now()<codeResendDeadline ||
      profileSwitchPending) return;
  codeResendRequested=true;
  refreshCodeResend();
  try {
    // Official TDLib fallback. The next transport comes from Telegram, not us.
    await request("resendAuthenticationCode",{reason:null},"login-code-resend");
    $("auth-code-next").textContent=tr("Заявката е изпратена. Изчакай новия код от Telegram.");
  } catch(_error) {
    // No OTP, request payload or API credentials are logged or persisted.
    codeResendRequested=false;
    $("auth-code-next").textContent=tr("Telegram отказа повторното изпращане. Опитай по-късно.");
    refreshCodeResend();
  }
}

function qrLoginAvailable() {
  return typeof window.DyrakQrLogin?.render==="function" &&
    typeof window.qrcode==="function";
}
function updateAuthMethodControls() {
  const selectable = currentState==="authorizationStateWaitTdlibParameters" ||
    currentState==="authorizationStateWaitPhoneNumber";
  $("auth-methods").hidden = !selectable || profileSwitchPending;
  $("auth-method-qr").hidden = !qrLoginAvailable();
  if (preferredAuthMethod==="qr" && !qrLoginAvailable()) preferredAuthMethod="phone";
  $("auth-method-phone").setAttribute("aria-pressed",String(preferredAuthMethod==="phone"));
  $("auth-method-qr").setAttribute("aria-pressed",String(preferredAuthMethod==="qr"));
  $("auth-method-help").textContent = preferredAuthMethod==="qr"
    ? tr("Вход с QR код от вече вписан Telegram на друго устройство. Потвърди влизането там.")
    : tr("Вход с телефонен номер. Telegram ще определи как да достави кода.");
}
function chooseAuthMethod(method) {
  if (!["phone","qr"].includes(method) || profileSwitchPending ||
      !["authorizationStateWaitTdlibParameters","authorizationStateWaitPhoneNumber"].includes(currentState) ||
      (method==="qr" && !qrLoginAvailable())) return;
  preferredAuthMethod=method;
  updateAuthMethodControls();
  if (currentState==="authorizationStateWaitPhoneNumber") {
    if (method==="qr") {
      // One attempt per auth state transition. Manual retry remains possible.
      qrAutoAttempted=true;
      void beginQrLogin();
    } else $("auth-value").focus?.();
  } else $("api-id").focus?.();
}
let qrRequestPending=false;
function clearQrLogin() {
  $("qr-login-panel").hidden=true;
  $("qr-login-status").textContent="";
  window.DyrakQrLogin?.clear($("qr-login-canvas"));
}
async function beginQrLogin() {
  if (currentState!=="authorizationStateWaitPhoneNumber" ||
      !window.DyrakQrLogin?.render || typeof window.qrcode!=="function" ||
      qrRequestPending || profileSwitchPending) return;
  qrRequestPending=true;
  $("qr-login-start").disabled=true;
  try {
    // TDLib generates the login token. Never generate our own token or
    // expose the official tg://login URL to any service or untrusted plugin.
    await request("requestQrCodeAuthentication",{other_user_ids:[]},"qr-login");
  } catch (_error) {
    // Error strings can originate from remote services; do not log tokens.
    toast(tr("QR входът не може да започне. Опитай отново или влез с телефон."));
  } finally {
    qrRequestPending=false;
    $("qr-login-start").disabled=currentState!=="authorizationStateWaitPhoneNumber";
  }
}
function authorization(state, details=null) {
  if (currentState === "authorizationStateReady" && state !== "authorizationStateReady") {
    purgeGhostJournal();
    window.DyrakRecoveryClear?.();
    window.DyrakBuiltInPlugins?.reset();
    window.DyrakTenPack?.reset();
    window.DyrakStage4?.reset();
    window.DyrakStage5?.reset();
    window.DyrakSignedPlugins?.reset();
    // Never display conversations from a previous logged-out account.
    chats.clear(); messages.clear(); history.clear(); files.clear(); drafts.clear();
    serverChatIds.clear();
    serverChatSequence += 1;
    $("known-chat-hint").textContent = "";
    activeChat = null;
    listMode = "main";
    folderId = 0;
    activeThreadId = 0;
    topicCache = [];
    typingActive = false;
    clearTimeout(draftTimer);
    clearTimeout(typingTimer);
    clearTimeout(typingClearTimer);
    $("folder-tabs").replaceChildren();
    $("folder-tabs").hidden = true;
    $("topic-tabs").replaceChildren();
    $("topic-tabs").hidden = true;
    $("typing-status").textContent = "";
    replyTo = null;
    closeForward();
    showReply();
    clearMessageSearch();
    resetGlobalSearch(true);
    $("chats").replaceChildren(); $("messages").replaceChildren();
    $("message").disabled = $("send").disabled = $("attach").disabled = true;
    $("chat-title").textContent = tr("Избери разговор");
    updateChatTools();
  }
  currentState = state;
  if (state==="authorizationStateWaitTdlibParameters") qrAutoAttempted=false;
  clearCodeDelivery();
  updateAuthMethodControls();
  const showingQr=state==="authorizationStateWaitOtherDeviceConfirmation";
  // Hide the QR option in native builds that do not bundle the renderer.
  $("qr-login-choice").hidden=state!=="authorizationStateWaitPhoneNumber" ||
    !window.DyrakQrLogin?.render || typeof window.qrcode!=="function";
  $("qr-login-start").disabled=qrRequestPending || state!=="authorizationStateWaitPhoneNumber";
  if (showingQr) {
    $("qr-login-panel").hidden=false;
    const link=details?.link;
    try {
      if (!window.DyrakQrLogin?.validLink(link))
        throw new Error("Invalid QR login token");
      window.DyrakQrLogin.render($("qr-login-canvas"),link);
      $("qr-login-status").textContent=tr("Сканирай QR кода в Telegram и потвърди влизането на телефона.");
    } catch (_error) {
      window.DyrakQrLogin?.clear($("qr-login-canvas"));
      $("qr-login-status").textContent=tr("QR кодът не е наличен. Опитай ново влизане.");
    }
  } else {
    clearQrLogin();
  }
  updateSecretChatAction();
  updatePythonSelected();
  $("global-search-query").disabled=state!=="authorizationStateReady";
  $("global-search-submit").disabled=state!=="authorizationStateReady";
  if (state === "authorizationStateReady") {
    $("register").hidden = true;
    $("welcome").hidden = true;
    $("messenger").hidden = false;
    window.DyrakBuiltInPlugins?.refresh();
      window.DyrakTenPack?.refresh();
      window.DyrakStage4?.refresh();
      window.DyrakStage5?.refresh();
    refresh();
    const epoch = ++ghostAuthEpoch;
    request("getMe", {}, "ghost-account:" + epoch).catch(() => {});
    return;
  }
  $("welcome").hidden = false;
  $("messenger").hidden = true;
  $("setup").hidden = state !== "authorizationStateWaitTdlibParameters";
  const form = formStates[state];
  $("login").hidden = !form;
  $("register").hidden = state !== "authorizationStateWaitRegistration";
  if (state==="authorizationStateWaitPhoneNumber" &&
      preferredAuthMethod==="qr" && qrLoginAvailable() && !qrAutoAttempted) {
    qrAutoAttempted=true;
    // Request is valid only once TDLib actually reaches WaitPhoneNumber.
    Promise.resolve().then(() => {
      if (currentState==="authorizationStateWaitPhoneNumber" &&
          preferredAuthMethod==="qr") return beginQrLogin();
    });
  }
  if (form) {
    $("auth-title").textContent = form[0];
    $("auth-hint").textContent = form[1];
    $("auth-label").textContent = form[2];
    $("auth-value").type = form[3];
    $("auth-value").value = "";
    $("auth-value").inputMode=state==="authorizationStateWaitPhoneNumber"?"tel":"text";
    $("auth-value").autocomplete="off";
    loginMethod = form[4];
    if (state==="authorizationStateWaitCode") showCodeDelivery(details);
  }
  if (state === "authorizationStateWaitPremiumPurchase") {
    toast(tr("Telegram изисква официален Premium абонамент за този вход. Заобикаляне не се поддържа."));
  }
}

async function configure(event) {
  event.preventDefault();
  try {
    await invoke("telegram_configure", {
      apiId: Number($("api-id").value),
      apiHash: $("api-hash").value.trim(),
      databasePassphrase: $("database-passphrase").value,
      useTestDc: $("test-dc").checked === true
    });
    $("api-hash").value = "";
    $("database-passphrase").value = "";
    toast(tr("Telegram конфигурацията е изпратена."));
  } catch (error) { toast(error); }
}

async function login(event) {
  event.preventDefault();
  const value = $("auth-value").value.trim();
  if (loginMethod==="setAuthenticationPhoneNumber" &&
      !/^\+[1-9][0-9]{5,14}$/.test(value)) {
    toast(tr("Въведи валиден международен номер, например +359888123456."));
    return;
  }
  if (loginMethod==="checkAuthenticationCode" &&
      (!value || value.length>64 || /[\x00-\x1f\x7f]/.test(value))) {
    toast(tr("Въведи валиден код за потвърждение."));
    $("auth-value").value="";
    return;
  }
  const argumentsByMethod = {
    setAuthenticationPhoneNumber: { phone_number: value },
    checkAuthenticationCode: { code: value },
    checkAuthenticationPassword: { password: value },
    setAuthenticationEmailAddress: { email_address: value },
    checkAuthenticationEmailCode: { code: { "@type": "emailAddressAuthenticationCode", code: value } }
  };
  try {
    await request(loginMethod, argumentsByMethod[loginMethod], "login");
    $("auth-value").value = "";
  } catch (error) {
    if (loginMethod==="checkAuthenticationCode") {
      $("auth-value").value="";
      toast(tr("Telegram отхвърли кода. Провери го и опитай отново."));
    } else toast(error);
  }
}

async function register(event) {
  event.preventDefault();
  const firstName = $("first-name").value.trim();
  const lastName = $("last-name").value.trim();
  if (!firstName) return;
  try {
    await request("registerUser", { first_name: firstName, last_name: lastName }, "register");
    $("first-name").value = "";
    $("last-name").value = "";
  } catch (error) { toast(error); }
}

function messenger() {
  return window.DyrakMessenger;
}
function currentList() {
  return messenger().chatList(listMode, folderId);
}
function refresh() {
  const list = currentList();
  request("loadChats", { chat_list: list, limit: 50 }, "load")
    .then(() => request("getChats", { chat_list: list, limit: 50 }, "list"))
    .then(() => listMode === "main" ? request("getChatFolders", {}, "folders") : null)
    .catch(toast);
}

async function searchKnownChatsOnServer() {
  const query = $("chat-search").value.trim();
  if (query.length < 2 || [...query].length > 200) {
    toast(tr("Въведи поне 2 и най-много 200 символа за търсене в Telegram."));
    return;
  }
  searchTerm = query.toLocaleLowerCase("bg-BG");
  const seq = ++serverChatSequence;
  serverChatIds.clear();
  renderChats();
  $("known-chat-hint").textContent = tr("Търсене в известните на Telegram разговори…");
  try {
    await request("searchChatsOnServer", { query, limit: 50 }, "known-chat-search:" + seq);
  } catch (error) {
    if (seq === serverChatSequence) $("known-chat-hint").textContent = tr("Търсенето не успя.");
    toast(error);
  }
}

function showOlder() {
  const state = history.get(activeChat);
  const button = $("older");
  button.hidden = !state || state.exhausted;
  button.disabled = !state || state.loading;
  button.textContent = state?.loading ? tr("Зареждане…") : tr("Зареди по-стари съобщения");
}

function loadHistory(chatId, older = false) {
  if (chatId === null || chatId === undefined) return;
  const state = history.get(chatId) || { loading: false, exhausted: false, cursor: 0 };
  if (state.loading || (older && state.exhausted)) return;
  state.loading = true;
  history.set(chatId, state);
  if (activeChat === chatId) showOlder();
  const cursor = older ? state.cursor : 0;
  request("getChatHistory", {
    chat_id: chatId, from_message_id: cursor, offset: older ? 1 : 0,
    limit: HISTORY_SIZE, only_local: false
  }, "history:" + chatId + ":" + cursor).catch((error) => {
    state.loading = false;
    showOlder();
    toast(error);
  });
}

function markRead(chatId) {
  if (chatId !== activeChat || $("disable-read-receipts").checked) return;
  const chatMessages = [...(messages.get(chatId)?.values() || [])];
  const ids = chatMessages.filter((msg) => !msg.is_outgoing).sort((a,b) => b.date-a.date).slice(0, 100).map((msg) => msg.id);
  if (ids.length) request("viewMessages", {
    chat_id: chatId, message_ids: ids, source: { "@type": "messageSourceChatHistory" }, force_read: true
  }, "read").catch(toast);
}

function readText(message) {
  const content = message?.content;
  if (content?.["@type"] === "messageText") return content.text?.text || "";
  const captions = {
    messagePhoto: tr("🖼 Снимка"), messageVideo: tr("🎬 Видео"), messageDocument: tr("📄 Документ"),
    messageAudio: tr("🎵 Аудио"), messageVoiceNote: tr("🎤 Гласово съобщение"),
    messageAnimation: "🎞 GIF", messageSticker: tr("🎟 Стикер"),
  };
  const label = captions[content?.["@type"]] || (content?.["@type"] ? "[" + content["@type"] + "]" : "");
  const caption = content?.caption?.text || "";
  return caption ? label + ": " + caption : label;
}

function renderChats() {
  const target = $("chats");
  target.replaceChildren();
  const listType = currentList()["@type"];
  const order = (chat) => messenger().orderOf(chat, listType);
  const ordered = [...chats.values()].filter((chat) => order(chat) > 0n || serverChatIds.has(chat.id))
    .sort((a, b) => order(a) === order(b) ? a.id - b.id : order(a) > order(b) ? -1 : 1);
  for (const chat of ordered) {
    if (!community().visibleChat(chat.unread_count, unreadFilter)) continue;
    if (!String(chat.title || "").toLocaleLowerCase("bg-BG").includes(searchTerm)) continue;
    const btn = document.createElement("button");
    btn.className = "chat" + (chat.id === activeChat ? " active" : "");
    const title = document.createElement("strong");
    title.textContent = community().visibleTitle(chat.title || String(chat.id), streamerMode);
    const preview = document.createElement("span");
    preview.className = "preview";
    preview.textContent = community().visibleMessage(readText(chat.last_message), streamerMode);
    const titleLine = document.createElement("span");
    titleLine.className = "title-line";
    titleLine.append(title);
    if (messenger().isPinned(chat, listType)) {
      const pin = document.createElement("span");
      pin.className = "pin";
      pin.textContent = "📌";
      titleLine.append(pin);
    }
    if (chat.unread_count > 0) {
      const badge = document.createElement("span");
      badge.className = "unread";
      badge.textContent = String(chat.unread_count > 99 ? "99+" : chat.unread_count);
      titleLine.append(badge);
    }
    btn.append(titleLine, preview);
    btn.addEventListener("click", () => openChat(chat));
    target.append(btn);
  }
  updateChatTools();
}

function insertSpotifyShareLink(){
  if (currentState!=="authorizationStateReady" || streamerMode ||
      profileSwitchPending || activeChat===null) return;
  const raw=prompt(tr("Постави официален Spotify линк (песен, албум, плейлист, изпълнител или подкаст):"),"");
  if(raw==null)return;
  try{
    const canonical=window.DyrakSpotifyLinks.normalizeSpotifyLink(raw);
    const prior=$("message").value.trimEnd();
    const next=prior ? prior+"\n"+canonical : canonical;
    if(Array.from(next).length>4096)throw Error("Draft too long");
    $("message").value=next;
    drafts.set(activeChat,next);
    updateCharacterCounter();
    toast(tr("Spotify линкът е добавен само в черновата. Изпращането е ръчно."));
  }catch(_){toast(tr("Невалиден официален Spotify линк."));}
}

function updateSecretChatAction() {
  const chat=chats.get(activeChat);
  const button=$("new-secret-chat");
  const canStart=currentState==="authorizationStateReady" &&
    !!window.__TAURI__?.tauri?.invoke && !profileSwitchPending &&
    chat?.type?.["@type"]==="chatTypePrivate" &&
    Number.isSafeInteger(chat.type.user_id) && chat.type.user_id>0;
  button.hidden=!canStart;
  button.disabled=!canStart;
  $("spotify-share").disabled=activeChat===null ||
    currentState!=="authorizationStateReady" || profileSwitchPending || streamerMode;
}
function openChat(chat) {
      if (activeChat !== null && activeChat !== chat.id) {
        drafts.set(activeChat, $("message").value);
        pushDraft(activeChat, $("message").value, activeThreadId);
        stopTyping(activeChat, activeThreadId);
      }
      window.DyrakSignedPlugins?.noteChatSwitch();
      window.DyrakBuiltInPlugins?.noteChatChange();
  window.DyrakTenPack?.noteChatChange();
    window.DyrakStage4?.noteChatChange();
    window.DyrakStage5?.noteChatChange();
      clearPythonPreview();
      activeChat = chat.id;
      window.DyrakBuiltInPlugins?.refresh();
      window.DyrakTenPack?.refresh();
      window.DyrakStage4?.refresh();
      window.DyrakStage5?.refresh();
      activeThreadId = 0;
      topicCache = [];
      renderTopics([]);
      updatePythonSelected();
      replyTo = null;
      closeForward();
      showReply();
      clearMessageSearch();
      $("search-query").disabled = $("search-submit").disabled = $("search-clear").disabled = streamerMode;
      $("message").value = drafts.has(chat.id) ? drafts.get(chat.id) : messenger().serverDraftText(chat);
      updateCharacterCounter();
      $("chat-title").textContent = community().visibleTitle(chat.title || tr("Разговор"), streamerMode);
      $("message").disabled = $("send").disabled = $("attach").disabled = false;
      $("typing-status").textContent = "";
      updateChatTools();
      if (!messages.has(chat.id)) messages.set(chat.id, new Map());
      renderMessages();
      if (!history.has(chat.id)) loadHistory(chat.id);
      else showOlder();
      markRead(chat.id);
      renderChats();
  updateSecretChatAction();
  if (messenger().isForum(chat)) {
    request("getForumTopics", messenger().forumTopicsRequest(chat.id), "topics:" + chat.id).catch(toast);
  }
}
function stopTyping(chatId, thread) {
  clearTimeout(typingTimer);
  if (!typingActive) return;
  typingActive = false;
  if ($("ghost-mode").checked || chatId == null) return;
  try {
    request("sendChatAction", messenger().typingRequest(chatId, false, thread), "typing-stop").catch(() => {});
  } catch { /* a closed chat must not block the composer */ }
}
function pushDraft(chatId, text, thread) {
  if (chatId == null || currentState !== "authorizationStateReady" || profileSwitchPending || streamerMode) return;
  try {
    request("setChatDraftMessage", messenger().draftRequest(chatId, text, Math.floor(Date.now() / 1000), thread), "draft").catch(() => {});
  } catch { /* the local composer still keeps the text */ }
}
function scheduleComposerSync() {
  updateCharacterCounter();
  if (activeChat === null) return;
  drafts.set(activeChat, $("message").value);
  if (pythonDraftPreview && $("message").value !== pythonDraftPreview.input) clearPythonPreview();
  if (!$("ghost-mode").checked && !streamerMode && currentState === "authorizationStateReady" && !profileSwitchPending) {
    const chatId = activeChat;
    const thread = activeThreadId;
    if (!typingActive) {
      typingActive = true;
      try { request("sendChatAction", messenger().typingRequest(chatId, true, thread), "typing").catch(() => {}); }
      catch { typingActive = false; }
    }
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => stopTyping(chatId, thread), 4000);
  }
  clearTimeout(draftTimer);
  const chatId = activeChat;
  const thread = activeThreadId;
  const text = $("message").value;
  draftTimer = setTimeout(() => pushDraft(chatId, text, thread), 700);
}
function renderTopics(rows) {
  topicCache = rows;
  const host = $("topic-tabs");
  host.replaceChildren();
  const forum = messenger().isForum(chats.get(activeChat));
  host.hidden = !forum;
  if (!forum) return;
  const all = document.createElement("button");
  all.type = "button";
  all.textContent = tr("Цялата група");
  all.setAttribute("aria-pressed", activeThreadId === 0 ? "true" : "false");
  all.addEventListener("click", () => { activeThreadId = 0; renderTopics(topicCache); });
  host.append(all);
  for (const topic of rows) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = topic.title;
    button.setAttribute("aria-pressed", activeThreadId === topic.id ? "true" : "false");
    button.addEventListener("click", () => { activeThreadId = topic.id; renderTopics(topicCache); });
    host.append(button);
  }
}
function showPeerActivity(chatId, action) {
  if (chatId !== activeChat) return;
  const label = messenger().actionLabel(action);
  if (!label || streamerMode) {
    $("typing-status").textContent = "";
    return;
  }
  $("typing-status").textContent = tr(label);
  clearTimeout(typingClearTimer);
  typingClearTimer = setTimeout(() => {
    if (activeChat === chatId) $("typing-status").textContent = "";
  }, 6000);
}
function updateChatTools() {
  const chat = chats.get(activeChat);
  const ready = currentState === "authorizationStateReady" && chat && !profileSwitchPending;
  for (const id of ["pin-chat", "mute-chat", "unread-chat", "archive-chat", "join-chat", "leave-chat"]) $(id).disabled = !ready;
  const group = ready && messenger().canJoin(chat);
  $("join-chat").hidden = !group;
  $("leave-chat").hidden = !group;
  if (!ready) return;
  const listType = currentList()["@type"];
  $("pin-chat").textContent = messenger().isPinned(chat, listType) ? tr("Откачи") : tr("Закачи");
  $("mute-chat").textContent = messenger().isMuted(chat) ? tr("Включи звука") : tr("Заглуши");
  $("archive-chat").textContent = messenger().inArchive(chat) ? tr("В основните") : tr("Архивирай");
}
function setList(mode, id = 0) {
  listMode = mode;
  folderId = id;
  $("list-main").setAttribute("aria-pressed", mode === "main" ? "true" : "false");
  $("list-archive").setAttribute("aria-pressed", mode === "archive" ? "true" : "false");
  for (const button of $("folder-tabs").querySelectorAll("button")) {
    button.setAttribute("aria-pressed", mode === "folder" && Number(button.dataset.folder) === id ? "true" : "false");
  }
  refresh();
}
function renderFolders(rows) {
  const tabs = messenger().folderTabs(rows);
  const host = $("folder-tabs");
  host.replaceChildren();
  host.hidden = tabs.length === 0;
  for (const tab of tabs) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.folder = String(tab.id);
    button.textContent = tab.title;
    button.setAttribute("aria-pressed", listMode === "folder" && folderId === tab.id ? "true" : "false");
    button.addEventListener("click", () => setList("folder", tab.id));
    host.append(button);
  }
}
async function openSavedMessages() {
  if (currentState !== "authorizationStateReady" || profileSwitchPending) return;
  await request("getMe", {}, "saved-me");
}
function maybeNotify(message) {
  const chat = chats.get(message?.chat_id);
  const decision = messenger().notificationDecision({
    enabled: $("desktop-notifications").checked === true,
    hidden: document.hidden === true,
    streamer: streamerMode,
    secret: chat?.type?.["@type"] === "chatTypeSecret",
    protectedContent: chat?.has_protected_content === true,
    outgoing: message?.is_outgoing === true,
    active: message?.chat_id === activeChat && document.hidden !== true
  });
  if (!decision.show || typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try { new Notification(decision.title, { body: tr(decision.body), tag: "dyrak-" + message.chat_id }); }
  catch { /* the browser can reject a notification without failing the chat */ }
}
function addMessage(msg) {
  if (!msg || msg.chat_id == null || msg.id == null) return;
  if (!messages.has(msg.chat_id)) messages.set(msg.chat_id, new Map());
  messages.get(msg.chat_id).set(msg.id, msg);
}

function downloadable(message) {
  const content = message?.content || {};
  const type = content["@type"];
  if (type === "messageDocument") return content.document?.document;
  if (type === "messageAudio") return content.audio?.audio;
  if (type === "messageVideo") return content.video?.video;
  if (type === "messageVoiceNote") return content.voice_note?.voice;
  if (type === "messageAnimation") return content.animation?.animation;
  if (type === "messagePhoto") return content.photo?.sizes?.at(-1)?.photo;
  return null;
}

function updateFile(file) {
  if (file?.id == null) return;
  files.set(file.id, file);
  if (activeChat !== null) renderMessages();
}

function showReply() {
  const panel = $("reply-preview");
  panel.hidden = !replyTo;
  $("reply-label").textContent = replyTo ? tr("Отговор на: ") + (streamerMode ? tr("скрито съобщение") : replyTo.summary) : "";
}

// Global TDLib search is cloud search. Official Secret Chats are deliberately excluded.
function resetGlobalSearch(clearQuery=false) {
  globalSearchEpoch++;
  globalSearchPending=false;
  globalSearchCursor="";
  globalSearchQuery="";
  globalSearchMessageIds.clear();
  pendingGlobalOpen=null;
  $("global-search-results").replaceChildren();
  $("global-search-results").hidden=true;
  $("global-search-more").hidden=true;
  $("global-search-more").disabled=true;
  $("global-search-status").textContent="";
  if(clearQuery)$("global-search-query").value="";
}
async function fetchGlobalSearchPage(first=false) {
  if(currentState!=="authorizationStateReady"||profileSwitchPending||streamerMode||
      globalSearchPending||!globalSearchQuery||(!first&&!globalSearchCursor))return;
  const epoch=globalSearchEpoch;
  const offset=first?"":globalSearchCursor;
  globalSearchPending=true;
  $("global-search-more").disabled=true;
  $("global-search-status").textContent=tr("Търсене в Telegram…");
  try {
    await request("searchMessages",{query:globalSearchQuery,
      offset,limit:40,min_date:0,max_date:0},"global-search:"+epoch);
  }catch(_){
    if(epoch===globalSearchEpoch){
      globalSearchPending=false;
      $("global-search-status").textContent=tr("Общото търсене не успя.");
      $("global-search-more").disabled=!globalSearchCursor;
    }
  }
}
function startGlobalSearch(event) {
  event?.preventDefault?.();
  if(currentState!=="authorizationStateReady"||streamerMode||profileSwitchPending)return;
  const query=$("global-search-query").value.trim();
  if(Array.from(query).length<2||Array.from(query).length>200||/[\x00-\x1f\x7f]/.test(query)){
    $("global-search-status").textContent=tr("Въведи между 2 и 200 символа.");
    return;
  }
  resetGlobalSearch();
  globalSearchQuery=query;
  $("global-search-results").hidden=false;
  fetchGlobalSearchPage(true);
}
function openGlobalSearchResult(message) {
  if(streamerMode||profileSwitchPending||currentState!=="authorizationStateReady"||
     !Number.isSafeInteger(message?.chat_id)||!Number.isSafeInteger(message?.id))return;
  const chat=chats.get(message.chat_id);
  if(chat){
    openChat(chat);
    addMessage(message);
    renderMessages();
  }else{
    pendingGlobalOpen={message,epoch:globalSearchEpoch};
    request("getChat",{chat_id:message.chat_id},
      "global-open:"+globalSearchEpoch+":"+message.chat_id).catch(()=>{
        pendingGlobalOpen=null;
        $("global-search-status").textContent=tr("Не може да се отвори разговорът.");
      });
  }
}
function renderGlobalSearchResults(found,extra) {
  const match=/^global-search:(\d+)$/.exec(extra);
  if(!match||Number(match[1])!==globalSearchEpoch||streamerMode||
      currentState!=="authorizationStateReady"||!globalSearchPending)return;
  globalSearchPending=false;
  const results=Array.isArray(found.messages)?found.messages:[];
  const target=$("global-search-results");
  target.hidden=false;
  for(const message of results){
    if(!Number.isSafeInteger(message?.chat_id)||
       !Number.isSafeInteger(message?.id))continue;
    const key=String(message.chat_id)+":"+String(message.id);
    if(globalSearchMessageIds.has(key))continue;
    globalSearchMessageIds.add(key);
    const button=document.createElement("button");
    button.type="button";
    button.className="global-search-hit";
    const title=document.createElement("strong");
    title.textContent=chats.get(message.chat_id)?.title||
      tr("Разговор ")+String(message.chat_id);
    const preview=document.createElement("span");
    preview.textContent=(readText(message)||tr("[друг тип съдържание]")).slice(0,320);
    button.append(title,preview);
    button.addEventListener("click",()=>openGlobalSearchResult(message));
    target.append(button);
  }
  const next=typeof found.next_offset==="string" &&
    found.next_offset.length<=2048 ? found.next_offset : "";
  globalSearchCursor=next;
  $("global-search-more").hidden=!next;
  $("global-search-more").disabled=!next;
  $("global-search-status").textContent=globalSearchMessageIds.size
    ?tr("Намерени съобщения: ")+globalSearchMessageIds.size
    :tr("Няма резултати. Тайните беседи не участват в общото търсене.");
}
async function createNativeSecretChat(){
  const chat=chats.get(activeChat);
  if(!window.__TAURI__?.tauri?.invoke||profileSwitchPending||
    currentState!=="authorizationStateReady"||
    chat?.type?.["@type"]!=="chatTypePrivate"||
    !Number.isSafeInteger(chat.type.user_id)||chat.type.user_id<=0)return;
  if(!confirm(tr("Да започна отделна Telegram тайна беседа с този контакт? Криптирането от край до край важи само в официалната тайна беседа на устройствата участници.")))return;
  try{
    await request("createNewSecretChat",{user_id:chat.type.user_id},
      "secret-create:"+chat.type.user_id);
  }catch(_){toast(tr("Неуспешно създаване на тайна беседа."));}
}

function clearMessageSearch() {
  $("search-results").hidden = true;
  $("search-results").replaceChildren();
  $("search-query").value = "";
  searchSequence += 1;
}

async function searchCurrentChat(event) {
  event.preventDefault();
  if (activeChat === null || streamerMode) return;
  const query = $("search-query").value.trim();
  if (!query || query.length > 200) {
    toast(tr("Въведи текст за търсене от 1 до 200 символа."));
    return;
  }
  const secret=chats.get(activeChat)?.type?.["@type"]==="chatTypeSecret";
  const marker=(secret?"search-secret:":"search:") + activeChat + ":" + (++searchSequence);
  $("search-results").hidden = false;
  $("search-results").replaceChildren();
  const p = document.createElement("p");
  p.textContent = tr("Търсене в Telegram…");
  $("search-results").append(p);
  try {
    if(secret){
      await request("searchSecretMessages",{
        chat_id:activeChat,query,offset:"",limit:40
      },marker);
    }else{
      await request("searchChatMessages",{
        chat_id:activeChat,query,from_message_id:0,offset:0,limit:40
      },marker);
    }
  } catch (error) { toast(error); }
}

function renderSearchResults(found, extra) {
  if (streamerMode) return;
  const match = /^search(?:-secret)?:(-?\d+):(\d+)$/.exec(extra);
  if (!match) return;
  const chatId = Number(match[1]);
  const sequence = Number(match[2]);
  if (chatId !== activeChat || sequence !== searchSequence) return;
  const target = $("search-results");
  target.hidden = false;
  target.replaceChildren();
  const results = found.messages || [];
  if (!results.length) {
    const p = document.createElement("p");
    p.textContent = tr("Няма резултати.");
    target.append(p);
    return;
  }
  for (const message of results) {
    if (message.chat_id !== chatId) continue;
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = readText(message) || tr("[друг тип съдържание]");
    button.addEventListener("click", () => {
      addMessage(message);
      renderMessages();
      toast(tr("Съобщението е добавено към историята на разговора."));
    });
    target.append(button);
  }
}

function buildAction(label, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

function editTextMessage(message) {
  if (!message.is_outgoing || message.content?.["@type"] !== "messageText") return;
  const updated = prompt(tr("Редактиране на изпратеното съобщение:"), readText(message));
  if (updated == null) return;
  if (!updated.trim() || [...updated].length > 4096) {
    toast(tr("Въведи между 1 и 4096 символа."));
    return;
  }
  request("editMessageText", {
    chat_id: message.chat_id,
    message_id: message.id,
    input_message_content: {
      "@type": "inputMessageText",
      text: { "@type": "formattedText", text: updated, entities: [] }
    }
  }, "edit:" + message.chat_id + ":" + message.id).catch(toast);
}

function deleteTextMessage(message) {
  if (!message.is_outgoing) return;
  if (!confirm(tr("Изтриване за всички участници, ако Telegram позволява?"))) return;
  request("deleteMessages", {
    chat_id: message.chat_id,
    message_ids: [message.id],
    revoke: true
  }, "delete:" + message.chat_id + ":" + message.id).catch(toast);
}

function closeForward() {
  forwardSelection = null;
  $("forward-panel").hidden = true;
  $("forward-target").replaceChildren();
  $("forward-target").value = "";
}

function chooseForward(message) {
  if (!message || message.id == null || message.chat_id == null) return;
  const destinations = [...chats.values()]
    .filter((chat) => (chat.positions || []).some((pos) => {
      try { return BigInt(pos.order || 0) > 0n; } catch { return false; }
    }))
    .sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), "bg-BG"));
  if (!destinations.length) {
    toast(tr("Зареди разговорите, преди да препратиш съобщение."));
    return;
  }
  forwardSelection = { chatId: message.chat_id, messageId: message.id };
  const target = $("forward-target");
  target.replaceChildren();
  for (const chat of destinations) {
    const option = document.createElement("option");
    option.value = String(chat.id);
    option.textContent = chat.title || String(chat.id);
    target.append(option);
  }
  target.value = String(destinations[0].id);
  $("forward-label").textContent = tr("Препращане на: ") + (readText(message).slice(0, 70) || tr("съобщение"));
  $("forward-panel").hidden = false;
}

async function submitForward() {
  const selected = forwardSelection;
  const destination = Number($("forward-target").value);
  if (!selected || !Number.isSafeInteger(destination) || !chats.has(destination)) {
    toast(tr("Избери действителен разговор от списъка."));
    return;
  }
  try {
    await request("forwardMessages", {
      chat_id: destination,
      from_chat_id: selected.chatId,
      message_ids: [selected.messageId],
      options: null,
      topic_id: null,
      send_copy: false,
      remove_caption: false
    }, "forward:" + selected.chatId + ":" + selected.messageId);
    closeForward();
    toast(tr("Заявката за препращане е изпратена към Telegram."));
  } catch (error) { toast(error); }
}

function changeReaction(message, emoji) {
  const reactions = message.interaction_info?.reactions?.reactions || [];
  const chosen = reactions.some((entry) => entry.type?.["@type"] === "reactionTypeEmoji"
    && entry.type.emoji === emoji && entry.is_chosen === true);
  const kind = chosen ? "removeMessageReaction" : "addMessageReaction";
  const args = {
    chat_id: message.chat_id,
    message_id: message.id,
    reaction_type: { "@type": "reactionTypeEmoji", emoji }
  };
  if (!chosen) {
    args.is_big = false;
    args.update_recent_reactions = true;
  }
  request(kind, args, "reaction:" + message.chat_id + ":" + message.id).catch(toast);
}

function renderMessages() {
  const target = $("messages");
  target.replaceChildren();
  const items = [...(messages.get(activeChat)?.values() || [])].sort((a, b) => a.date - b.date || a.id - b.id);
  for (const msg of items) {
    const item = document.createElement("div");
    item.className = "bubble" + (msg.is_outgoing ? " mine" : "");
    const thumb = streamerMode ? null : messenger().thumbnailSrc(msg);
    if (thumb) {
      const image = document.createElement("img");
      image.className = "thumb";
      image.alt = "";
      image.src = thumb;
      item.append(image);
    }
    const body = document.createElement("div");
    body.textContent = community().visibleMessage(readText(msg), streamerMode);
    const time = document.createElement("small");
    const stamp = !streamerMode && msg.date ? new Date(msg.date * 1000).toLocaleTimeString("bg-BG", { hour: "2-digit", minute: "2-digit" }) : "";
    const mark = streamerMode ? "" : messenger().readMark(msg, chats.get(msg.chat_id));
    const ticks = mark === "read" ? " ✓✓" : mark === "sent" ? " ✓" : "";
    time.textContent = stamp + ticks;
    item.append(body, time);
    const actions = document.createElement("div");
    actions.className = "actions";
    actions.append(buildAction(tr("↩ Отговор"), () => {
      replyTo = { chatId: msg.chat_id, messageId: msg.id, summary: streamerMode ? tr("скрито съобщение") : readText(msg).slice(0, 80) || tr("съобщение") };
      showReply();
      $("message").focus?.();
    }));
    if (msg.is_outgoing && msg.content?.["@type"] === "messageText") {
      if (!streamerMode) actions.append(buildAction(tr("Редактирай"), () => editTextMessage(msg)));
    }
    if (msg.is_outgoing) {
      actions.append(buildAction(tr("Изтрий"), () => deleteTextMessage(msg)));
    }
    if (!streamerMode) actions.append(buildAction(tr("Препрати"), () => chooseForward(msg)));
    for (const emoji of ["👍", "❤️", "😂", "🔥"]) {
      const reactions = msg.interaction_info?.reactions?.reactions || [];
      const reaction = reactions.find((entry) => entry.type?.["@type"] === "reactionTypeEmoji" && entry.type.emoji === emoji);
      const label = reaction ? emoji + " " + reaction.total_count : emoji;
      actions.append(buildAction(label, () => changeReaction(msg, emoji)));
    }
    item.append(actions);
    if (msg.sending_state?.["@type"] === "messageSendingStateFailed") item.classList.add("failed");
    if (msg.sending_state?.["@type"] === "messageSendingStatePending") item.classList.add("pending");
    const original = downloadable(msg);
    if (original?.id != null) {
      const saved = files.get(original.id) || original;
      if (saved?.local?.is_downloading_completed) {
        const info = document.createElement("div");
        info.className = "download-note";
        info.textContent = streamerMode ? tr("Файлът е скрит") : tr("Файл: ") + (saved.local.path || tr("изтеглен"));
        item.append(info);
      } else {
        const download = document.createElement("button");
        download.type = "button";
        download.className = "attachment";
        download.textContent = saved?.local?.is_downloading_active ? tr("Изтегляне…") : tr("Изтегли файла");
        download.disabled = !!saved?.local?.is_downloading_active;
        download.addEventListener("click", () => {
          request("downloadFile", { file_id: original.id, priority: 16, offset: 0, limit: 0, synchronous: false }, "download:" + original.id).catch(toast);
        });
        item.append(download);
      }
    }
    target.append(item);
  }
  target.scrollTop = target.scrollHeight;
  refreshGhostJournal();
}

function eventReceived(event) {
  if (profileSwitchPending) return;
  const type = event?.["@type"];
  const extra = String(event?.["@extra"] || "");
  if (type === "updateAuthorizationState") {
    authorization(event.authorization_state?.["@type"] || "",event.authorization_state);
  } else if (type?.startsWith("authorizationState")) {
    authorization(type,event);
  } else if (type === "updateConnectionState") {
    const statuses = {
      connectionStateWaitingForNetwork: tr("Чакане на интернет…"),
      connectionStateConnecting: tr("Свързване към Telegram…"),
      connectionStateConnectingToProxy: tr("Свързване чрез прокси…"),
      connectionStateUpdating: tr("Синхронизиране…"),
      connectionStateReady: tr("Свързан")
    };
    $("connection").textContent = statuses[event.state?.["@type"]] || "";
  } else if (type === "user" && extra === "ghost-account:" + ghostAuthEpoch) {
    const id = String(event.id || "");
    if (currentState === "authorizationStateReady" && /^[1-9][0-9]{0,18}$/.test(id)) {
      ghostAccountId = id;
      refreshGhostJournal();
    }
  } else if (type === "user" && extra === "saved-me") {
    try {
      const userId = messenger().savedUserId(event);
      request("createPrivateChat", messenger().privateChatRequest(userId), "saved-open").catch(toast);
    } catch (error) { toast(error); }
  } else if (type === "chatFolders" && extra === "folders") {
    renderFolders(event.chat_folders || []);
  } else if (type === "chats") {
    if (extra.startsWith("known-chat-search:")) {
      const seq = Number(extra.slice("known-chat-search:".length));
      if (seq !== serverChatSequence) return;
      serverChatIds.clear();
      for (const id of event.chat_ids || []) {
        if (!Number.isSafeInteger(id)) continue;
        serverChatIds.add(id);
        request("getChat", { chat_id: id }, "known-chat:" + seq + ":" + id).catch(toast);
      }
      $("known-chat-hint").textContent = serverChatIds.size
        ? tr("Намерени разговори: ") + serverChatIds.size
        : tr("Няма намерени разговори.");
      renderChats();
    } else {
      for (const id of event.chat_ids || []) request("getChat", { chat_id: id }, "chat:" + id).catch(toast);
    }
  } else if (type === "chat" || type === "updateNewChat") {
    const chat = type === "chat" ? event : event.chat;
    if (chat) {
      chats.set(chat.id,chat);
      renderChats();
      if(extra==="global-open:"+globalSearchEpoch+":"+chat.id &&
         pendingGlobalOpen?.epoch===globalSearchEpoch &&
         pendingGlobalOpen.message.chat_id===chat.id){
        const message=pendingGlobalOpen.message;
        pendingGlobalOpen=null;
        openGlobalSearchResult(message);
      }else if(extra.startsWith("secret-create:") &&
          chat.type?.["@type"]==="chatTypeSecret"){
        openChat(chat);
      }else if(extra==="saved-open"){
        openChat(chat);
        toast(tr("Запазените съобщения са отворени."));
      }else if(extra==="public-open"){
        openChat(chat);
        toast(tr("Публичният разговор е отворен."));
      }
    }
  } else if (type === "updateChatTitle") {
    const chat = chats.get(event.chat_id);
    if (chat) { chat.title = event.title; renderChats(); }
  } else if (type === "updateChatHasProtectedContent") {
    const chat = chats.get(event.chat_id);
    if (chat) chat.has_protected_content = event.has_protected_content === true;
    if (event.has_protected_content === true) {
      ghostJournal?.clearChat(event.chat_id);
      if (ghostArchive?.unlocked) ghostArchive.clearChat(event.chat_id)
        .then(refreshGhostJournal).catch(() => toast("Архивът не можа да бъде изчистен."));
    }
    if (event.chat_id === activeChat) refreshGhostJournal();
  } else if (type === "forumTopics" && extra === "topics:" + activeChat) {
    renderTopics(messenger().topicRows(event));
  } else if (type === "updateChatAction" || type === "updateUserChatAction") {
    showPeerActivity(event.chat_id, event.action);
  } else if (type === "updateChatReadOutbox") {
    const chat = chats.get(event.chat_id);
    if (chat) {
      chat.last_read_outbox_message_id = event.last_read_outbox_message_id;
      if (event.chat_id === activeChat) renderMessages();
    }
  } else if (type === "updateChatDraftMessage") {
    const chat = chats.get(event.chat_id);
    if (chat) chat.draft_message = event.draft_message;
  } else if (type === "updateChatLastMessage") {
    const chat = chats.get(event.chat_id);
    if (chat) {
      chat.last_message = event.last_message;
      chat.positions = event.positions || chat.positions;
      renderChats();
    }
  } else if (type === "updateChatPosition") {
    const chat = chats.get(event.chat_id);
    if (chat) {
       const listId = JSON.stringify(event.position?.list || {});
      chat.positions = (chat.positions || []).filter((p) => JSON.stringify(p.list || {}) !== listId);
      if (event.position && Number(event.position.order || 0) !== 0) chat.positions.push(event.position);
      renderChats();
    }
  } else if (type === "updateChatNotificationSettings") {
    const chat = chats.get(event.chat_id);
    if (chat) {
      chat.notification_settings = event.notification_settings;
      if (event.chat_id === activeChat) updateChatTools();
    }
  } else if (type === "updateChatReadInbox") {
    const chat = chats.get(event.chat_id);
    if (chat) {
      chat.unread_count = event.unread_count;
      chat.last_read_inbox_message_id = event.last_read_inbox_message_id;
      renderChats();
    }
  } else if (type === "updateChatAddedToList" || type === "updateChatRemovedFromList") {
    request("getChat", { chat_id: event.chat_id }, "chat:" + event.chat_id).catch(toast);
  } else if (type === "foundMessages") {
    if(extra.startsWith("global-search:"))renderGlobalSearchResults(event,extra);
    else if(extra.startsWith("search-secret:"))renderSearchResults(event,extra);
  } else if (type === "foundChatMessages") {
    renderSearchResults(event, extra);
  } else if (type === "messages") {
    // TDLib forwardMessages also returns a "messages" object. Never treat
    // its result as a history page and corrupt the pagination cursor.
    if (extra.startsWith("forward:")) {
      for (const message of event.messages || []) addMessage(message);
      if ((event.messages || []).some((message) => message?.chat_id === activeChat)) {
        renderMessages();
      }
      return;
    }
    const match = /^history:(-?\d+):(\d+)$/.exec(extra);
    if (!match) return;
    const chatId = Number(match[1]);
    const page = (event.messages || []).filter((msg) => msg?.id != null && msg.chat_id === chatId);
    for (const msg of page) addMessage(msg);
    if (chatId != null) {
      const state = history.get(chatId) || { loading: false, exhausted: false, cursor: 0 };
      state.loading = false;
      if (!page.length) {
        state.exhausted = true;
      } else {
        const oldest = page.reduce((min, msg) => Math.min(min, Number(msg.id)), Infinity);
        if (state.cursor !== 0 && oldest >= state.cursor) state.exhausted = true;
        else if (Number.isFinite(oldest)) state.cursor = oldest;
      }
      history.set(chatId, state);
      if (chatId === activeChat) {
        showOlder();
        renderMessages();
        markRead(chatId);
      }
    }
  } else if (type === "message" || type === "updateNewMessage") {
    const msg = type === "message" ? event : event.message;
    addMessage(msg);
    maybeNotify(msg);
    if (msg?.chat_id === activeChat) { renderMessages(); markRead(activeChat); }
  } else if (type === "updateMessageSendSucceeded" || type === "updateMessageSendFailed") {
    const msg = event.message;
    if (msg?.chat_id != null) {
      messages.get(msg.chat_id)?.delete(event.old_message_id);
      addMessage(msg);
      if (msg.chat_id === activeChat) renderMessages();
      if (type === "updateMessageSendFailed") toast(tr("Съобщението не е изпратено: ") + (event.error?.message || tr("Грешка")));
    }
  } else if (type === "updateMessageContent") {
    const msg = messages.get(event.chat_id)?.get(event.message_id);
    if (msg) {
      const previous = readText(msg);
      const next = event.new_content?.["@type"] === "messageText" ? event.new_content.text?.text : null;
      if (typeof next === "string" && next !== previous) ghostJournal?.captureEdited(msg,chats.get(event.chat_id));
      msg.content = event.new_content;
      if (event.chat_id === activeChat) renderMessages();
    }
  } else if (type === "updateMessageInteractionInfo") {
    const msg = messages.get(event.chat_id)?.get(event.message_id);
    if (msg) {
      msg.interaction_info = event.interaction_info;
      if (event.chat_id === activeChat) renderMessages();
    }
  } else if (type === "updateMessageEdited") {
    const msg = messages.get(event.chat_id)?.get(event.message_id);
    if (msg) { msg.edit_date = event.edit_date; if (event.chat_id === activeChat) renderMessages(); }
  } else if (type === "updateDeleteMessages") {
    const collection = messages.get(event.chat_id);
    if (event.is_permanent === true && event.from_cache !== true) {
      ghostJournal?.captureDeleted(event.chat_id,event.message_ids || [],collection,chats.get(event.chat_id));
    }
    for (const id of event.message_ids || []) collection?.delete(id);
    if (event.chat_id === activeChat) renderMessages();
  } else if (type === "file" || type === "updateFile") {
    updateFile(type === "file" ? event : event.file);
  } else if (type === "error") {
    const global=/^global-search:(\d+)$/.exec(extra);
    if(global && Number(global[1])===globalSearchEpoch){
      globalSearchPending=false;
      $("global-search-status").textContent=tr("Общото търсене не успя.");
      $("global-search-more").disabled=!globalSearchCursor;
      return;
    }
    const match = /^history:(-?\d+):/.exec(extra);
    if (match) {
      const state = history.get(Number(match[1]));
      if (state) state.loading = false;
      showOlder();
    }
    toast("Telegram: " + (event.message || tr("Грешка")));
  }
}

// The user must click Schedule and explicitly confirm; TDLib, not a
// background timer, handles one-time delivery. No anonymity is promised.
async function scheduleMessage() {
  if (profileSwitchPending || activeChat === null) return;
  const chatId=activeChat;
  const text=$("message").value.trim();
  if (!text || Array.from(text).length>4096) {
    toast(tr("Напиши съобщение до 4096 символа."));
    return;
  }
  let options;
  try {
    options=window.DyrakSchedule.parseLocal($("schedule-date").value);
  } catch (error) {
    toast(String(error));
    return;
  }
  if (!requireSensitiveDraftConsent(text)) return;
  if (!confirm(tr("Да планирам еднократно изпращане чрез Telegram на избраната дата?"))) return;
  const reply=replyTo?.chatId===chatId?replyTo:null;
  try {
    await request("sendMessage",{
      chat_id:chatId,
      ...(activeThreadId > 0 ? { message_thread_id: activeThreadId } : {}),
      options,
      ...(reply?{reply_to:{"@type":"inputMessageReplyToMessage",message_id:reply.messageId,checklist_task_id:0}}:{}),
      input_message_content:{"@type":"inputMessageText",text:{"@type":"formattedText",text,entities:[]}}
    },"scheduled:"+chatId);
    if (activeChat===chatId && $("message").value.trim()===text) {
      $("message").value="";
      $("schedule-date").value="";
      drafts.delete(chatId);
      replyTo=null;
      showReply();
      updateCharacterCounter();
    }
    stopTyping(chatId, activeThreadId);
    pushDraft(chatId, "", activeThreadId);
    toast(tr("Заявката за планиране е изпратена към TDLib. Изчакай потвърждение от Telegram."));
  } catch (error) {
    toast(tr("Планиране: ")+String(error));
  }
}

async function compose(event) {
  event.preventDefault();
  if (activeChat === null) return;
  const chatId = activeChat;
  const text = $("message").value.trim();
  if (!text) return;
  if (!requireSensitiveDraftConsent(text)) return;
  if (confirmBeforeSend && !confirm(tr("Да изпратя това съобщение?"))) return;
  const reply = replyTo?.chatId === chatId ? replyTo : null;
  $("message").value = "";
  updateCharacterCounter();
  replyTo = null;
  showReply();
  drafts.delete(activeChat);
  try {
    await request("sendMessage", {
      chat_id: chatId,
      ...(activeThreadId > 0 ? { message_thread_id: activeThreadId } : {}),
      ...(reply ? { reply_to: { "@type": "inputMessageReplyToMessage", message_id: reply.messageId, checklist_task_id: 0 } } : {}),
      input_message_content: {
        "@type": "inputMessageText",
        text: { "@type": "formattedText", text, entities: [] }
      }
    }, "sent");
    stopTyping(chatId, activeThreadId);
    pushDraft(chatId, "", activeThreadId);
  } catch (error) {
    if (activeChat === chatId) {
      $("message").value = text;
      updateCharacterCounter();
      replyTo = reply;
      showReply();
    }
    drafts.set(chatId, text);
    toast(error);
  }
}

async function boot() {
  $("stars-lab-open").addEventListener("click", showStarsLab);
  $("stars-lab-close").addEventListener("click", () => {
    $("stars-lab-panel").hidden = true;
    starsLab = null;
  });
  $("stars-lab-reset").addEventListener("click", () => {
    starsLab = window.DyrakStarsLab.createLab();
    renderStarsLab();
  });
  const starsButtons = {
    "stars-lab-checkout": "checkout",
    "stars-lab-client-result": "client_result",
    "stars-lab-receipt": "receipt",
    "stars-lab-wrong-amount": "wrong_amount",
    "stars-lab-wrong-payload": "wrong_payload",
    "stars-lab-cancelled": "cancelled",
    "stars-lab-duplicate": "duplicate"
  };
  for (const [id, scenario] of Object.entries(starsButtons)) {
    $(id).addEventListener("click", () => starsLabScenario(scenario));
  }
  $("streamer-mode").addEventListener("change", changeStreamerMode);
  $("ghost-mode").addEventListener("change", () => {
    // Ghost Mode stops read receipts and typing from this client only.
    $("disable-read-receipts").checked = $("ghost-mode").checked;
    if ($("ghost-mode").checked && activeChat !== null) stopTyping(activeChat, activeThreadId);
  });
  $("disable-read-receipts").addEventListener("change", () => {
    $("ghost-mode").checked = $("disable-read-receipts").checked;
  });
  $("archive-deleted").addEventListener("change", () => {
    updateGhostCapture();
    refreshGhostJournal();
  });
  $("ghost-journal-clear").addEventListener("click", () => {
    ghostJournal?.clear();
    refreshGhostJournal();
  });
  $("ghost-archive-unlock").addEventListener("click", async () => {
    if (!ghostArchive || !ghostAccountId || currentState !== "authorizationStateReady") return;
    const field = $("ghost-archive-passphrase");
    const password = field.value;
    field.value = "";
    try {
      await ghostArchive.unlock(ghostAccountId,password);
      updateGhostCapture();
      refreshGhostJournal();
    } catch (_) { toast("Архивът не се отключи. Провери паролата и защитеното хранилище."); }
  });
  $("ghost-archive-lock").addEventListener("click", () => {
    ghostArchive?.lock();
    updateGhostCapture();
    refreshGhostJournal();
  });
  $("ghost-archive-clear").addEventListener("click", async () => {
    if (!ghostArchive?.unlocked || !confirm("Да изтрия всички записи от криптирания архив на този акаунт?")) return;
    try { await ghostArchive.clear(); refreshGhostJournal(); }
    catch (_) { toast("Архивът не можа да бъде изчистен."); }
  });
  $("ghost-story-stealth").addEventListener("click", async () => {
    if (currentState !== "authorizationStateReady") return;
    try {
      await request("activateStoryStealthMode");
      toast("Заявката за Story Stealth Mode е изпратена. Изисква Telegram Premium и потвърждение от Telegram.");
    } catch (_) { toast("Telegram отказа Story Stealth Mode. Провери Premium статуса."); }
  });
  for (const [id,online] of [["ghost-presence-offline",false],["ghost-presence-online",true]]) {
    $(id).addEventListener("click", async () => {
      if (currentState !== "authorizationStateReady") return;
      try {
        await request("setOption", {name:"online",value:{"@type":"optionValueBoolean",value:online}});
        toast(online ? "Изпратена е заявка за онлайн статус." :
          "Изпратена е заявка за офлайн статус. Другите устройства и Telegram може да показват активност.");
      } catch (_) { toast("Telegram отказа промяната на присъствието."); }
    });
  }
  $("unread-filter").addEventListener("change", () => {
    unreadFilter = $("unread-filter").checked === true;
    renderChats();
  });
  $("schedule-send").addEventListener("click", scheduleMessage);
  $("list-main").addEventListener("click", () => setList("main"));
  $("list-archive").addEventListener("click", () => setList("archive"));
  $("open-saved").addEventListener("click", () => { openSavedMessages().catch(toast); });
  $("pin-chat").addEventListener("click", () => {
    const chat = chats.get(activeChat);
    if (!chat) return;
    const list = currentList();
    const pinned = messenger().isPinned(chat, list["@type"]);
    request("toggleChatIsPinned", messenger().pinRequest(chat.id, { mode: listMode, folderId }, !pinned), "pin").catch(toast);
  });
  $("mute-chat").addEventListener("click", () => {
    const chat = chats.get(activeChat);
    if (!chat) return;
    request("setChatNotificationSettings", messenger().muteRequest(chat.id, !messenger().isMuted(chat)), "mute:" + chat.id).catch(toast);
  });
  $("unread-chat").addEventListener("click", () => {
    if (activeChat === null) return;
    request("toggleChatIsMarkedAsUnread", messenger().unreadRequest(activeChat, true), "unread").catch(toast);
  });
  $("archive-chat").addEventListener("click", () => {
    const chat = chats.get(activeChat);
    if (!chat) return;
    request("addChatToList", messenger().listMoveRequest(chat.id, !messenger().inArchive(chat)), "archive").catch(toast);
  });
  $("join-chat").addEventListener("click", () => {
    if (activeChat === null) return;
    request("joinChat", messenger().membershipRequest(activeChat, true), "join").catch(toast);
    toast(tr("Заявката за членство е изпратена към Telegram."));
  });
  $("leave-chat").addEventListener("click", () => {
    if (activeChat === null) return;
    if (!confirm(tr("Да напусна този разговор? Съобщенията остават в Telegram."))) return;
    request("leaveChat", messenger().membershipRequest(activeChat, false), "leave").catch(toast);
    toast(tr("Заявката за напускане е изпратена към Telegram."));
  });
  $("public-chat").addEventListener("submit", (event) => {
    event.preventDefault();
    if (currentState !== "authorizationStateReady" || profileSwitchPending) return;
    try {
      request("searchPublicChat", messenger().publicChatRequest($("public-username").value), "public-open").catch(toast);
    } catch { toast(tr("Невалидно публично име.")); }
  });
  $("desktop-notifications").addEventListener("change", () => {
    if ($("desktop-notifications").checked !== true || typeof Notification === "undefined") return;
    if (Notification.permission === "default") Notification.requestPermission().then((permission) => {
      if (permission !== "granted") {
        $("desktop-notifications").checked = false;
        toast(tr("Известията са отказани от браузъра."));
      }
    }).catch(() => { $("desktop-notifications").checked = false; });
  });
  $("warn-secrets").addEventListener("change", () => {
    warnSensitiveDrafts = $("warn-secrets").checked === true;
  });
  $("message").addEventListener("paste", (event) => {
    if (!warnSensitiveDrafts) return;
    const text = event?.clipboardData?.getData?.("text/plain");
    if (typeof text === "string" && text.length <= 32768 &&
        !requireSensitiveDraftConsent(text)) {
      event.preventDefault?.();
    }
  });
  $("confirm-send").addEventListener("change", () => {
    confirmBeforeSend = $("confirm-send").checked === true;
  });
  $("template-insert").addEventListener("click", insertTemplate);
  $("plugin-toggle").addEventListener("click", togglePlugin);
  $("foreign-plugin-choice").addEventListener("change",updateForeignSelected);
  $("python-plugin-choice").addEventListener("change",()=>{clearPythonPreview();updatePythonSelected();});
  $("message").addEventListener("input",()=>{
    if (pythonDraftPreview && $("message").value !== pythonDraftPreview.input) clearPythonPreview();
  });
  $("python-plugin-grant").addEventListener("click",grantPythonPlugin);
  $("python-plugin-remove").addEventListener("click",removePythonPlugin);
  $("python-plugin-run").addEventListener("click",runPythonPlugin);
  $("python-plugin-insert").addEventListener("click",insertPythonPreview);
  $("python-plugin-import").addEventListener("click",async()=>{
    if(profileSwitchPending || currentState!=="authorizationStateReady")return;
    try { await invoke("telegram_python_plugin_import"); }
    catch (_) { $("python-plugin-status").textContent=tr("Неуспешен импорт на Python плъгин."); }
  });
  if (!window.__TAURI__?.tauri?.invoke) $("python-plugin-manager").hidden=true;
  $("foreign-plugin-remove").addEventListener("click",removeForeignPlugin);
  $("foreign-plugin-import").addEventListener("click",async()=>{
    if(profileSwitchPending)return;
    try{await invoke("telegram_foreign_plugin_import");}
    catch(err){toast(tr("Карантина: ")+String(err));}
  });
  $("plugin-manager-choice").addEventListener("change", updatePluginToggle);
  $("template-import").addEventListener("click", async () => {
    if (profileSwitchPending) return;
    try { await invoke("telegram_import_template_extension"); }
    catch (error) { toast(tr("Импорт на шаблон: ") + String(error)); }
  });
  $("profile-create").addEventListener("click", createProfile);
  $("profile-switch").addEventListener("click", async () => {
    try { await activateProfile($("profile-picker").value); }
    catch (error) { toast(tr("Профил: ") + String(error)); }
  });
  $("auth-method-phone").addEventListener("click",()=>chooseAuthMethod("phone"));
  $("auth-method-qr").addEventListener("click",()=>chooseAuthMethod("qr"));
  $("setup").addEventListener("submit", configure);
  $("login").addEventListener("submit", login);
  $("qr-login-start").addEventListener("click", beginQrLogin);
  $("auth-code-resend").addEventListener("click", resendAuthCode);
  $("compose").addEventListener("submit", compose);
  $("refresh").addEventListener("click", refresh);
  $("register").addEventListener("submit", register);
  $("message-search").addEventListener("submit", searchCurrentChat);
  $("global-message-search").addEventListener("submit", startGlobalSearch);
  $("global-search-more").addEventListener("click",()=>fetchGlobalSearchPage(false));
  $("global-search-query").addEventListener("input",()=>{
    if($("global-search-query").value.trim()!==globalSearchQuery)resetGlobalSearch();
  });
  $("new-secret-chat").addEventListener("click",createNativeSecretChat);
  $("spotify-share").addEventListener("click",insertSpotifyShareLink);
  $("search-clear").addEventListener("click", clearMessageSearch);
  $("cancel-reply").addEventListener("click", () => { replyTo = null; showReply(); });
  $("forward-confirm").addEventListener("click", submitForward);
  $("forward-cancel").addEventListener("click", closeForward);
  $("message").addEventListener("input", scheduleComposerSync);
  $("older").addEventListener("click", () => loadHistory(activeChat, true));
  $("attach").addEventListener("click", async () => {
    if (activeChat === null) return;
    try {
      await invoke("telegram_pick_attachment", {
        chatId: activeChat, kind: $("attachment-kind").value || "document"
      });
    }
    catch (error) { toast(tr("Файл: ") + error); }
  });
  $("chat-search-server").addEventListener("click", searchKnownChatsOnServer);
  $("chat-search").addEventListener("input", () => {
    searchTerm = $("chat-search").value.toLocaleLowerCase("bg-BG").trim();
    serverChatSequence += 1;
    serverChatIds.clear();
    $("known-chat-hint").textContent = "";
    renderChats();
  });
  $("logout").addEventListener("click", () => {
    if (confirm(tr("Да излезеш от Telegram на това устройство?"))) {
      purgeGhostJournal();
      window.DyrakRecoveryClear?.();
      window.DyrakBuiltInPlugins?.reset();
    window.DyrakTenPack?.reset();
    window.DyrakStage4?.reset();
    window.DyrakStage5?.reset();
      resetGlobalSearch(true);
      window.DyrakSignedPlugins?.reset();
      request("logOut").catch(toast);
    }
  });
  updateCharacterCounter();
  refreshGhostJournal();
  if (!invoke || !listen) {
    runtimeStatus(tr("error: Няма защитена връзка с TDLib. Използвай Tauri или браузърния TDWeb пакет."));
    return;
  }
  await listen("telegram:event", (event) => eventReceived(event.payload));
  await listen("telegram:file-error", (event) => toast(tr("Файл: ") + String(event.payload)));
  await listen("telegram:foreign-plugin",(event)=>{
    if(profileSwitchPending)return;
    if(event.payload?.ok){
      toast(tr("Пакетът е поставен в карантина. Кодът НЕ се изпълнява."));
      refreshForeignPlugins().catch(error=>toast(tr("Карантина: ")+error));
    }else{
      toast(tr("Отказан чужд плъгин: ")+String(event.payload?.error||tr("Невалиден пакет")));
    }
  });
  await listen("telegram:python-plugin", (event) => {
    if (profileSwitchPending) return;
    $("python-plugin-status").textContent = event.payload?.ok
      ? tr("Python плъгинът е проверен и инсталиран, но остава забранен.")
      : tr("Отказан Python плъгин: ") + String(event.payload?.error || tr("Невалиден код"));
    if (event.payload?.ok) refreshPythonPlugins().catch(()=>{});
  });
  await listen("telegram:template-extension", (event) => {
    if (profileSwitchPending) return;
    if (event.payload?.ok) {
      toast(tr("Импортирани локални шаблони."));
      refreshTemplates().catch((error) => toast(tr("Шаблони: ") + String(error)));
    } else {
      toast(tr("Шаблони: ") + String(event.payload?.error || tr("Невалиден JSON")));
    }
  });
  await listen("telegram:status", (event) => {
    runtimeStatus(String(event.payload));
    if (event.payload === "ready") request("getAuthorizationState").catch(toast);
  });
  try {
    await refreshProfiles();
    try { await refreshTemplates(); }
    catch (error) { toast(tr("Шаблони: ") + String(error)); }
    try { await refreshForeignPlugins(); }
    catch (error) { toast(tr("Карантина: ")+String(error)); }
    try { await refreshPythonPlugins(); }
    catch (_) { $("python-plugin-status").textContent=tr("Python плъгините не са достъпни."); }
    const status = await invoke("telegram_status");
    runtimeStatus(status);
    if (status === "ready") await request("getAuthorizationState");
    if (status === "starting") {
      setTimeout(async () => {
        try {
          const next = await invoke("telegram_status");
          runtimeStatus(next);
          if (next === "ready") await request("getAuthorizationState");
        } catch (error) { toast(error); }
      }, 750);
    }
  } catch (error) { runtimeStatus("error: " + String(error)); }
}
boot();
