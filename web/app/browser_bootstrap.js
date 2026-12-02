// Browser bootstrap. TDWeb runs only on this origin in a Web Worker.
// Desktop Tauri remains unchanged and continues loading app.js directly.
import {createBrowserRuntime} from "./browser_runtime.js";

const message=document.getElementById("browser-notice");
const tr = (value, values) => window.DyrakI18n?.t(value, values) ?? value;
const setInfo=(text)=>{if(message) message.textContent=text;};
function pickTemplate() {
  return new Promise((resolve,reject) => {
    const input=document.createElement("input");
    input.type="file";
    input.accept=".json,application/json";
    input.hidden=true;
    const finish=(file)=>{input.remove();resolve(file);};
    input.addEventListener("change",()=>finish(input.files?.[0]??null),{once:true});
    input.addEventListener("cancel",()=>finish(null),{once:true});
    document.body.append(input);
    try { input.click(); } catch(error) { input.remove();reject(error); }
  });
}
try {
  if(!window.isSecureContext) throw new Error(tr("Нужен е HTTPS или localhost."));
  const library=window.tdweb;
  const TdClient=library?.default||library?.TdClient||library;
  const runtime=createBrowserRuntime({TdClient,pickTemplate});
  window.DyrakWebRuntime=runtime;
  window.__DYRAKDGRAM_BROWSER__=true;
  const field=document.getElementById("database-passphrase");
  if(field) {
    field.required=false;
    field.value="";
    field.closest("label")?.setAttribute("hidden","");
  }
  // No desktop passphrase exists when TDWeb runs with an ephemeral database.
  // The shared desktop HTML's recovery warning must not mislead browser users.
  const desktopDbHint=document.getElementById("desktop-db-hint");
  if(desktopDbHint) desktopDbHint.hidden=true;
  document.querySelector(".profile-switcher")?.setAttribute("hidden","");
  for(const id of ["attach","profile-switch","profile-create"]) {
    const button=document.getElementById(id);
    if(button){button.disabled=true;button.hidden=true;}
  }
  const readyNotice =
    "🌐 Уеб режим: Telegram работи локално чрез TDWeb/WebAssembly. " +
    "Без собствен backend и без запазена парола за базата. Ползвай личен браузър. " +
    "Съвместимостта и сигурността на TDWeb изискват допълнителни реални проверки.";
  setInfo(tr(readyNotice));
  window.addEventListener?.("dyrakdgram:languagechange", () => setInfo(tr(readyNotice)));
} catch(error) {
  const detail=String(error?.message||tr("TDWeb не е наличен."));
  window.DyrakWebRuntime={
    tauri:{invoke:async command=>command==="telegram_status"?"error: "+detail:
       command==="telegram_profile_list"?{profiles:[],selected_id:"",restart_required:false}:
       command==="telegram_template_extensions"?{templates:[],plugins:[]}:
       Promise.reject(new Error(detail))},
    event:{listen:async()=>()=>{}}
  };
  setInfo(tr("Уеб режимът не може да стартира: ")+detail);
}
await import("./app.js");
