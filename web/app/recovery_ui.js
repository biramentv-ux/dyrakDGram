// Independent MIT recovery dashboard. No remote services, no credential/session readers.
import {
 RECOVERY_LIMITS,scanSelectedFiles,parseTelegramJSON,parseTelegramHTML,
 normalizeTDLibPage,filterRecoveryRows,exportRecoveryJSON,exportRecoveryCSV
} from "./recovery_core.js";

const strings={
 bg:{open:"🗃 Възстановяване",title:"🗃 Локално възстановяване на Telegram данни",
   intro:"Само достъпни данни от твои експорти и разрешени TDLib разговори. Не отключва блокирани групи. Без четене на tdata или сесийни файлове. Данните остават в паметта на този прозорец.",
   files:"Импорт JSON/HTML (.json, .html)",scan:"Сканирай избрана папка (само имена и размери)",
   choose:"Импортирай избраните файлове",scanbutton:"Сканирай локалното копие",
   tdlib:"Прочети историята на избрания разговор чрез TDLib (до 300 съобщения)",
   hint:"Избери разрешен разговор в клиента, след което потвърди извличането. Защитените и тайните чатове се изключват.",
   search:"Търси в намерените съобщения",downloadJson:"Експорт JSON",downloadCsv:"Експорт CSV",clear:"Изчисти всички данни",close:"Затвори",
   empty:"Няма заредени архивни съобщения.",messages:"Съобщения",media:"Медийни файлове",exports:"Експорти",ignored:"Пропуснати",scanned:"Сканирани",
   error:"Грешка",invalid:"Избери Telegram JSON/HTML експорти (до 12 файла по 8 MiB).",
   imported:"Импортирани съобщения",scannedDone:"Сканирането приключи. Файловете НЕ са прочетени или променени.",
   tdConfirm:"Да извлека до 300 налични съобщения от избрания разговор само за локален преглед?",
   tdStarted:"Извличане на разрешена история чрез TDLib…",tdDone:"Извлечени съобщения чрез TDLib",tdDenied:"Изисква се влязъл акаунт и обикновен, незащитен избран разговор.",
   tdTimeout:"TDLib не върна отговор навреме. Няма доказано извлечени данни.",
   cleared:"Локалните данни са изчистени.",noRows:"Няма резултати.",truncated:"Показани са първите 200 от текущото търсене.",
   limit:"Ограничението за съобщения е достигнато.",stale:"Сесията или разговорът се промени. Извличането е спряно."},
 en:{open:"🗃 Recovery",title:"🗃 Local Telegram data recovery",
   intro:"Available data from your exports and authorized TDLib chats only. Cannot unlock blocked groups. No tdata/session access. Data stays in this window's memory.",
   files:"Import JSON/HTML (.json, .html)",scan:"Scan chosen directory (names and sizes only)",
   choose:"Import selected files",scanbutton:"Scan local copy",
   tdlib:"Read selected chat history via TDLib (up to 300 messages)",
   hint:"Select a permitted chat in the client before confirming. Secret and protected chats are excluded.",
   search:"Search recovered messages",downloadJson:"Export JSON",downloadCsv:"Export CSV",clear:"Clear all data",close:"Close",
   empty:"No recovery messages loaded.",messages:"Messages",media:"Media",exports:"Exports",ignored:"Ignored",scanned:"Scanned",
   error:"Error",invalid:"Choose Telegram JSON/HTML exports (up to 12 files, 8 MiB each).",
   imported:"Imported messages",scannedDone:"Scan finished. Files were NOT read or modified.",
   tdConfirm:"Read up to 300 available messages from the selected chat for local review only?",
   tdStarted:"Reading authorized TDLib history…",tdDone:"TDLib messages retrieved",tdDenied:"Sign in and select a normal, unprotected chat first.",
   tdTimeout:"TDLib did not reply in time; no data was proven retrieved.",
   cleared:"Local data cleared.",noRows:"No results.",truncated:"Showing first 200 search results.",
   limit:"Message limit reached.",stale:"Chat/session changed. Recovery stopped."},
 ru:{open:"🗃 Восстановление",title:"🗃 Локальное восстановление данных Telegram",
   intro:"Только ваши экспорты и доступные чаты TDLib. Заблокированные группы не открывает. Без доступа к tdata и файлам сессий. Данные хранятся в памяти окна.",
   files:"Импорт JSON/HTML (.json, .html)",scan:"Сканировать выбранную папку (только имена и размеры)",
   choose:"Импортировать файлы",scanbutton:"Сканировать локальную копию",
   tdlib:"Читать выбранный чат через TDLib (до 300 сообщений)",
   hint:"Выберите доступный обычный чат. Секретные и защищённые чаты исключены.",
   search:"Поиск по найденным сообщениям",downloadJson:"Экспорт JSON",downloadCsv:"Экспорт CSV",clear:"Очистить данные",close:"Закрыть",
   empty:"Нет импортированных сообщений.",messages:"Сообщения",media:"Медиа",exports:"Экспорты",ignored:"Пропущено",scanned:"Просканировано",
   error:"Ошибка",invalid:"Выберите экспорт Telegram JSON/HTML (до 12 файлов по 8 МиБ).",
   imported:"Импортировано сообщений",scannedDone:"Сканирование завершено. Файлы НЕ прочитаны и НЕ изменены.",
   tdConfirm:"Прочитать до 300 доступных сообщений выбранного чата только для локального просмотра?",
   tdStarted:"Чтение разрешённой истории TDLib…",tdDone:"Сообщений TDLib извлечено",tdDenied:"Требуется вход и выбранный обычный незащищённый чат.",
   tdTimeout:"TDLib не ответил вовремя. Извлечение не подтверждено.",
   cleared:"Локальные данные очищены.",noRows:"Нет результатов.",truncated:"Показаны первые 200 результатов.",
   limit:"Достигнут лимит сообщений.",stale:"Сессия или чат изменены. Чтение остановлено."}
};
function locale() {const key=window.DyrakI18n?.locale||"bg";return strings[key]?key:"bg";}
function t(key) {return strings[locale()][key]||strings.bg[key]||key;}
const el=id=>document.getElementById(id);
function download(text,name,type) {
 const file=new Blob([text],{type}),url=URL.createObjectURL(file);
 const a=document.createElement("a");
 a.href=url;a.download=name;a.rel="noopener";
 a.click();
 // Revoke after the click is dispatched; never persist files in the browser.
 setTimeout(()=>URL.revokeObjectURL(url),1200);
}
export function mountRecoveryUI(){
 const dialog=el("recovery-dialog");
 if(!dialog)return null;
 const files=el("recovery-files"),folder=el("recovery-folder"),status=el("recovery-status");
 const rowsNode=el("recovery-results"),stats=el("recovery-stats");
 let rows=[],scan=null,pending=false,epoch=0,unlisten=null;
 const bridge=()=>window.__TAURI__||window.DyrakWebRuntime;
 const context=()=>window.DyrakRecoveryContext;
 function alive(token,chatId){const c=context();return token===epoch && c?.isAuthorized() &&
      c?.selectedChatId()===chatId && !c?.isRestricted();}
 function reset() {
   epoch++;pending=false;rows=[];scan=null;
   if(files) files.value="";
   if(folder) folder.value="";
   el("recovery-search").value="";
   status.textContent=t("cleared");render();
 }
 window.DyrakRecoveryClear=reset;
 function render() {
   const match=filterRecoveryRows(rows,el("recovery-search").value);
   stats.textContent=t("messages")+": "+rows.length+" | "+t("exports")+": "+(scan?.exports.length||0)+
      " | "+t("media")+": "+(scan?.media.length||0)+" | "+t("scanned")+": "+(scan?.scanned||0)+
      " | "+t("ignored")+": "+(scan?.ignored||0);
   rowsNode.replaceChildren();
   if(!match.length){const p=document.createElement("p");p.textContent=t(rows.length?"noRows":"empty");rowsNode.append(p);}
   for(const row of match.slice(0,200)){
     const article=document.createElement("article");
     const label=document.createElement("small");
     label.textContent=[row.chat,row.date,row.sender].filter(Boolean).join(" · ");
     const body=document.createElement("div");
     body.textContent=row.text||row.media?.map(m=>m.path).join(" · ")||"📎";
     article.append(label,body);rowsNode.append(article);
   }
   if(match.length>200){const p=document.createElement("p");p.textContent=t("truncated");rowsNode.append(p);}
   // Selected-folder inventory is metadata only. Never open or dereference paths.
   const found=[...(scan?.exports||[]),...(scan?.media||[])];
   for(const item of found.slice(0,100)){
     const entry=document.createElement("article");
     const label=document.createElement("small");
     label.textContent=t("media")+": "+item.bytes+" bytes";
     const path=document.createElement("div");
     path.textContent=item.path;
     entry.append(label,path);rowsNode.append(entry);
   }
   el("recovery-json").disabled=!rows.length && !(scan?.scanned>0);
   el("recovery-csv").disabled=!rows.length;
   el("recovery-tdlib").disabled=pending;
   el("recovery-import").disabled=pending;
   el("recovery-scan").disabled=pending;
 }
 function setText(){
   for(const [id,key] of [
     ["recovery-open","open"],["recovery-title","title"],["recovery-intro","intro"],
     ["recovery-files-label","files"],["recovery-folder-label","scan"],
     ["recovery-import","choose"],["recovery-scan","scanbutton"],
     ["recovery-tdlib","tdlib"],["recovery-hint","hint"],
     ["recovery-json","downloadJson"],["recovery-csv","downloadCsv"],
     ["recovery-clear","clear"],["recovery-close","close"]
   ])el(id).textContent=t(key);
   el("recovery-search").placeholder=t("search");
   el("recovery-search").setAttribute("aria-label",t("search"));
   render();
 }
 async function importFiles(){
   if(pending)return;
   const selected=Array.from(files.files||[]);
   if(!selected.length || selected.length>RECOVERY_LIMITS.maxFiles ||
      selected.some(f=>!Number.isSafeInteger(f.size)||f.size>RECOVERY_LIMITS.maxFileBytes||
      f.size===0 || !/\.(json|html|htm)$/i.test(f.name))){
     status.textContent=t("invalid");return;
   }
   pending=true;render();
   try{
     const token=++epoch;
     let incoming=[];
     for(const file of selected){
       if(token!==epoch)throw Error(t("stale"));
       const text=await file.text();
       const parsed=/\.json$/i.test(file.name)
         ?parseTelegramJSON(text):parseTelegramHTML(text,file.name);
       if(incoming.length+rows.length+parsed.length>RECOVERY_LIMITS.maxMessages)
         throw Error(t("limit"));
       incoming.push(...parsed);
     }
     if(token!==epoch)throw Error(t("stale"));
     rows.push(...incoming);
     status.textContent=t("imported")+": "+incoming.length;
   }catch(error){status.textContent=t("error")+": "+String(error.message||error);}
   finally{pending=false;files.value="";render();}
 }
 function scanFolder(){
   if(pending)return;
   try{scan=scanSelectedFiles(folder.files);
      status.textContent=t("scannedDone");}
   catch(error){status.textContent=t("error")+": "+String(error.message||error);}
   finally{folder.value="";render();}
 }
 async function fetchHistory(){
   if(pending)return;
   const c=context(),chatId=c?.selectedChatId();
   if(!c?.isAuthorized() || !Number.isSafeInteger(chatId)||chatId===0||c?.isRestricted()){
     status.textContent=t("tdDenied");return;
   }
   if(!confirm(t("tdConfirm")))return;
   pending=true;const token=++epoch;
   status.textContent=t("tdStarted");render();
   let cursor=0,total=0;
   const seen=new Set(),newRows=[];
   try{
     if(typeof bridge()?.event?.listen!=="function" || typeof bridge()?.tauri?.invoke!=="function")
       throw Error(t("tdDenied"));
     let sequence=0;
     const waiters=new Map();
     unlisten=await bridge().event.listen("telegram:event",message=>{
       const event=message?.payload;
       const extra=event?.["@extra"];
       if(typeof extra!=="string"||!extra.startsWith("recovery:"))return;
       const waiter=waiters.get(extra);
       if(!waiter)return;
       waiters.delete(extra);clearTimeout(waiter.timer);
       if(event["@type"]==="error")waiter.reject(Error(String(event.message||"TDLib error").slice(0,200)));
       else if(event["@type"]==="messages")waiter.resolve(event);
       else waiter.reject(Error("Unexpected TDLib response"));
     });
     while(total<RECOVERY_LIMITS.maxTDLibMessages && alive(token,chatId)){
       const extra="recovery:"+token+":"+(++sequence);
       const result=new Promise((resolve,reject)=>{
         const timer=setTimeout(()=>{waiters.delete(extra);reject(Error(t("tdTimeout")));},15000);
         waiters.set(extra,{resolve,reject,timer});
       });
       const req={"@type":"getChatHistory",chat_id:chatId,from_message_id:cursor,
         offset:cursor?1:0,limit:Math.min(50,RECOVERY_LIMITS.maxTDLibMessages-total),
         only_local:false,"@extra":extra};
       try{await bridge().tauri.invoke("telegram_send",{request:req});}
       catch(error){const waiter=waiters.get(extra);if(waiter){clearTimeout(waiter.timer);waiters.delete(extra);
         waiter.reject(error);} }
       const response=await result;
       if(!alive(token,chatId))throw Error(t("stale"));
       const page=normalizeTDLibPage(response,chatId);
       if(!page.length)break;
       let oldest=Infinity,added=0;
       for(const entry of page){
         const id=Number(entry.id);
         if(id<oldest)oldest=id;
         if(seen.has(entry.id))continue;
         seen.add(entry.id);newRows.push(entry);added++;total++;
       }
       if(!added || !Number.isFinite(oldest) || (cursor>0&&oldest>=cursor))break;
       cursor=oldest;
       if(page.length<2)break;
     }
     if(!alive(token,chatId))throw Error(t("stale"));
     if(rows.length+newRows.length>RECOVERY_LIMITS.maxMessages)throw Error(t("limit"));
     rows.push(...newRows);
     status.textContent=t("tdDone")+": "+newRows.length;
   }catch(error){
     status.textContent=t("error")+": "+String(error.message||error);
   }finally{
     if(typeof unlisten==="function")unlisten();unlisten=null;
     // All waiters' timers are individually settled; old results are ignored.
     pending=false;render();
   }
 }
 el("recovery-open").addEventListener("click",()=>dialog.showModal());
 el("recovery-close").addEventListener("click",()=>dialog.close());
 el("recovery-import").addEventListener("click",importFiles);
 el("recovery-scan").addEventListener("click",scanFolder);
 el("recovery-tdlib").addEventListener("click",fetchHistory);
 el("recovery-search").addEventListener("input",render);
 el("recovery-json").addEventListener("click",()=>{if(rows.length || scan?.scanned>0)download(exportRecoveryJSON(rows,scan),"dyrak-recovery.json","application/json;charset=utf-8");});
 el("recovery-csv").addEventListener("click",()=>{if(rows.length)download(exportRecoveryCSV(rows),"dyrak-recovery.csv","text/csv;charset=utf-8");});
 el("recovery-clear").addEventListener("click",reset);
 window.addEventListener?.("dyrakdgram:languagechange",setText);
 setText();
 return {reset,render};
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mountRecoveryUI,{once:true});
else mountRecoveryUI();
