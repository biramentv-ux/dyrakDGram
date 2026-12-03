// Trusted local stage-three UI. It never accepts executable extensions.
import {TEN_PACK,ACCENTS,CONVERSIONS,TenPackSession,convertUnit} from "./ten_pack_core.js";
const locale=()=>["bg","en","ru"].includes(window.DyrakI18n?.locale)?window.DyrakI18n.locale:"bg";
const words={
 bg:{title:"🧩 Пакет от 10 полезни плъгина",hint:"Без облачно съхранение. Разрешенията, задачите, бележките и картите са само за този разговор и тази сесия.",
  names:["Тъмен/светъл режим","Цветни теми","Известия за разговора","Пестене на енергия","Монитор на изгледа","Бърз достъп","Задачи","Бележки","Учебни карти","Мерни единици"],
  dark:"Тъмен",light:"Светъл",blue:"Син",violet:"Виолетов",green:"Зелен",on:"Включи",off:"Изключи",mute:"Заглуши/включи текущия чат",notify:"Превключи браузърните известия",perf:"Провери локалния изглед",saved:"Отвори Запазени съобщения",task:"Нова задача",note:"Нова бележка",front:"Въпрос",back:"Отговор",add:"Добави",remove:"Изтрий",complete:"Готово",again:"Върни",reveal:"Покажи отговор",conceal:"Скрий отговор",convert:"Преобразувай",value:"Стойност",preview:"Само на този екран",blocked:"Избери разрешен обикновен чат, без скриване.",done:"Изпълнено локално.",failed:"Невалидни данни или недостъпна операция.",sample:"Видими съобщения",uptime:"Секунди от зареждане",empty:"Няма записи"},
 en:{title:"🧩 Pack of 10 useful plugins",hint:"No cloud storage. Grants, tasks, notes and cards last only for this chat session.",
  names:["Dark/light mode","Color themes","Chat notifications","Energy saving","View monitor","Quick launch","Tasks","Notes","Flashcards","Unit converter"],
  dark:"Dark",light:"Light",blue:"Blue",violet:"Violet",green:"Green",on:"On",off:"Off",mute:"Mute/unmute current chat",notify:"Toggle browser notifications",perf:"Inspect local view",saved:"Open Saved Messages",task:"New task",note:"New note",front:"Question",back:"Answer",add:"Add",remove:"Delete",complete:"Done",again:"Undo",reveal:"Reveal answer",conceal:"Hide answer",convert:"Convert",value:"Value",preview:"On-screen only",blocked:"Select an allowed normal chat with masking off.",done:"Local action completed.",failed:"Invalid data or unavailable action.",sample:"Visible messages",uptime:"Seconds since load",empty:"No entries"},
 ru:{title:"🧩 Пакет из 10 полезных плагинов",hint:"Без облачного хранения. Разрешения, задачи, заметки и карточки только для этого чата и сессии.",
  names:["Тёмный/светлый режим","Цветовые темы","Уведомления чата","Экономия энергии","Монитор экрана","Быстрый доступ","Задачи","Заметки","Карточки","Конвертер единиц"],
  dark:"Тёмный",light:"Светлый",blue:"Синий",violet:"Фиолетовый",green:"Зелёный",on:"Вкл.",off:"Выкл.",mute:"Заглушить/включить чат",notify:"Переключить уведомления браузера",perf:"Проверить экран",saved:"Открыть Избранное",task:"Новая задача",note:"Новая заметка",front:"Вопрос",back:"Ответ",add:"Добавить",remove:"Удалить",complete:"Готово",again:"Вернуть",reveal:"Показать ответ",conceal:"Скрыть ответ",convert:"Конвертировать",value:"Значение",preview:"Только на экране",blocked:"Выберите доступный обычный чат без маскировки.",done:"Локальное действие выполнено.",failed:"Неверные данные или недоступное действие.",sample:"Видимые сообщения",uptime:"Секунды после загрузки",empty:"Нет записей"}
};
function t(key){return (words[locale()]||words.bg)[key]||key;}
function el(tag,parent,text){
 const node=document.createElement(tag);if(text!==undefined)node.textContent=text;
 if(parent)parent.append(node);
 return node;
}
function control(tag,parent,id,label,max=0){
 const node=el(tag,parent);node.id=id;
 node.setAttribute("aria-label",label);if(max)node.maxLength=max;
 return node;
}
function button(parent,label,handler,id){
 const node=el("button",parent,label);node.type="button";if(id)node.id=id;
 node.addEventListener("click",handler);return node;
}
function labelInput(parent,labelText,id,max=0,tag="input"){
 const wrap=el("label",parent,labelText);
 return control(tag,wrap,id,labelText,max);
}
export function mountTenPack(){
 const host=document.getElementById("ten-pack-mount");
 if(!host)return null;
 const panel=document.getElementById("ten-pack-panel");
 const store=new TenPackSession(), toggles=new Map(), sections=new Map(), resultNodes=new Map();
 const ctx=()=>window.DyrakBuiltInContext;
 const available=()=>ctx()?.available()===true;
 const allowed=id=>available()&&store.enabled(id);
 let started=typeof performance!=="undefined"?performance.now():0;
 const nameIndex=new Map(TEN_PACK.map((p,i)=>[p.id,i]));
 const hint=document.getElementById("ten-pack-hint");
 const toggleGroup=el("div",host);toggleGroup.className="ten-pack-toggles";
 const content=el("div",host);content.className="ten-pack-content";
 const feedback=el("p",host);feedback.setAttribute("role","status");
 function info(msg){feedback.textContent=msg;}
 function snapshot(){
  if(!available())return;
  try{
   for(const collection of ["tasks","notes","cards"]){
    const output=resultNodes.get(collection);output.replaceChildren();
    const id={tasks:"legacy-042",notes:"legacy-043",cards:"legacy-097"}[collection];
    if(!allowed(id))continue;
    for(const row of store.snapshot(collection)){
      const item=el("div",output);item.className="ten-pack-item";
      if(collection==="cards"){
        el("span",item,row.front);
        const answer=el("span",item);answer.hidden=true;answer.textContent=row.back;
        button(item,t("reveal"),()=>{
          answer.hidden=!answer.hidden;
        });
      }else{
        el("span",item,row.text);
      }
      if(collection==="tasks")button(item,row.done?t("again"):t("complete"),()=>{
        if(!allowed(id))return;store.toggleTask(row.id);snapshot();
      });
      button(item,t("remove"),()=>{
        if(!allowed(id))return;store.remove(collection,row.id);snapshot();
      });
    }
   }
  }catch{info(t("failed"));}
 }
 function setMode(){
  const root=document.documentElement;
  root.dataset.tenDark=store.enabled("legacy-017")?store.theme:"dark";
  root.dataset.tenAccent=store.enabled("legacy-018")?store.accent:"blue";
  root.dataset.tenEconomy=store.enabled("legacy-020")&&store.economy?"on":"off";
 }
 function refresh(){
  hint.textContent=available()?t("hint"):t("blocked");
  panel.querySelector("summary").textContent=t("title");
  TEN_PACK.forEach(({id},index)=>{
    const toggle=toggles.get(id);
    toggle.disabled=!available();toggle.checked=available()&&store.enabled(id);
    const section=sections.get(id);
    section.hidden=!allowed(id);
    toggle.parentNode.lastChild.textContent=t("names")[index]||TEN_PACK[index].name;
  });
  setMode();
 }
 function reset(){
  store.reset();panel.open=false;feedback.textContent="";
  resultNodes.forEach(node=>node.replaceChildren());
  started=typeof performance!=="undefined"?performance.now():0;
  refresh();
 }
 // Do not retain local notes and tasks across chats, profiles or auth sessions.
 function noteChatChange(){reset();}
 TEN_PACK.forEach(({id},index)=>{
  const wrap=el("label",toggleGroup);
  const input=control("input",wrap,"ten-pack-grant-"+id,t("names")[index]);input.type="checkbox";
  el("span",wrap,t("names")[index]);
  toggles.set(id,input);
  const section=el("section",content);section.id="ten-pack-"+id;sections.set(id,section);
  el("h4",section,t("names")[index]);
  input.addEventListener("change",()=>{
    if(!available()){input.checked=false;return;}
    try{store.setEnabled(id,input.checked);snapshot();refresh();info(t("done"));}
    catch{info(t("failed"));refresh();}
  });
 });
 const select=(section,values,id)=>{
  const input=control("select",section,id,id);
  for(const [value,text] of values){const o=el("option",input,text);o.value=value;}
  return input;
 };
 const dark=select(sections.get("legacy-017"),[["dark",t("dark")],["light",t("light")]],"ten-pack-dark");
 dark.addEventListener("change",()=>{
   if(!allowed("legacy-017"))return;
   try{store.setTheme(dark.value);setMode();}catch{info(t("failed"));}
 });
 const accent=select(sections.get("legacy-018"),ACCENTS.map(x=>[x,t(x)]),"ten-pack-accent");
 accent.addEventListener("change",()=>{
   if(!allowed("legacy-018"))return;
   try{store.setAccent(accent.value);setMode();}catch{info(t("failed"));}
 });
 const notif=sections.get("legacy-019");
 button(notif,t("notify"),()=>{
   if(!allowed("legacy-019"))return;
   try{if(ctx()?.toggleBrowserNotifications()!==true)throw Error("Unavailable");info(t("done"));}
   catch{info(t("failed"));}
 },"ten-pack-notify");
 button(notif,t("mute"),()=>{
   if(!allowed("legacy-019"))return;
   try{if(ctx()?.toggleCurrentMute()!==true)throw Error("Unavailable");info(t("done"));}
   catch{info(t("failed"));}
 },"ten-pack-mute");
 const economy=sections.get("legacy-020");
 const ecoCheck=control("input",economy,"ten-pack-economy",t("on"));ecoCheck.type="checkbox";
 el("span",economy,t("on"));
 ecoCheck.addEventListener("change",()=>{
   if(!allowed("legacy-020"))return;
   store.setEconomy(ecoCheck.checked);setMode();
 });
 const monitor=sections.get("legacy-022");
 const perf=el("output",monitor);
 button(monitor,t("perf"),()=>{
   if(!allowed("legacy-022"))return;
   const elapsed=Math.max(0,Math.round(((typeof performance!=="undefined"?performance.now():0)-started)/1000));
   const visible=ctx()?.visibleMessageCount?.()??0;
   perf.textContent=t("sample")+": "+visible+" · "+t("uptime")+": "+elapsed;
 },"ten-pack-monitor");
 button(sections.get("legacy-026"),t("saved"),()=>{
   if(!allowed("legacy-026"))return;
   try{if(ctx()?.openSaved()!==true)throw Error("Unavailable");}catch{info(t("failed"));}
 },"ten-pack-saved");
 for(const [collection,id,placeholder,max] of [
   ["tasks","legacy-042","task",160],["notes","legacy-043","note",300]
 ]){
   const section=sections.get(id);
   const input=labelInput(section,t(placeholder),"ten-pack-input-"+collection,max,collection==="notes"?"textarea":"input");
   const output=el("div",section);resultNodes.set(collection,output);
   button(section,t("add"),()=>{
     if(!allowed(id))return;
     try{
       if(collection==="tasks")store.addTask(input.value);else store.addNote(input.value);
       input.value="";snapshot();info(t("done"));
     }catch{info(t("failed"));}
   },"ten-pack-add-"+collection);
 }
 const cards=sections.get("legacy-097");
 const front=labelInput(cards,t("front"),"ten-pack-front",120);
 const back=labelInput(cards,t("back"),"ten-pack-back",120);
 const cardItems=el("div",cards);resultNodes.set("cards",cardItems);
 button(cards,t("add"),()=>{
   if(!allowed("legacy-097"))return;
   try{store.addCard(front.value,back.value);front.value="";back.value="";snapshot();info(t("done"));}
   catch{info(t("failed"));}
 },"ten-pack-add-cards");
 const converter=sections.get("legacy-099");
 const value=labelInput(converter,t("value"),"ten-pack-value",30);
 const modes=select(converter,CONVERSIONS.map(x=>[x,x]),"ten-pack-units");
 const conversion=el("output",converter);
 button(converter,t("convert"),()=>{
   if(!allowed("legacy-099"))return;
   try{conversion.textContent=convertUnit(value.value,modes.value);info(t("done"));}
   catch{conversion.textContent="";info(t("failed"));}
 },"ten-pack-convert");
 // Maintain stable selectors for CI and non-persistent permissions.
 window.DyrakTenPack=Object.freeze({reset,noteChatChange,refresh});
 window.addEventListener?.("dyrakdgram:languagechange",()=>refresh());
 refresh();
 return {reset,noteChatChange,refresh};
}
if(typeof document!=="undefined"){
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mountTenPack,{once:true});
 else mountTenPack();
}
