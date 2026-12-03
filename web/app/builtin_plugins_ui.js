// Trusted first-party built-ins. No dynamic plugin code or Telegram API access.
import {
  BUILTIN_STAGE1,QUICK_REPLIES,EMOJI_SET,selectLocale,
  quickReply,selectEmoji,filterLoadedMessages,summarizeLoadedMessages
} from "./builtin_plugins_core.js";
import {calculateBasic} from "./builtin_calculator.js";

const languages={
  bg:{heading:"🧩 Вградени плъгини · Етап 1",hint:"Работят само с текущо заредени, незасекретени данни. Изключени са по подразбиране. Нищо не се изпраща автоматично.",
    titles:["Бързи отговори","Филтриране на съобщения","Статистика","Емоджи"],
    insert:"Вмъкни в чернова",filter:"Филтрирай",stats:"Покажи статистика",
    query:"Търси сред заредените съобщения",all:"Всички",incoming:"Получени",outgoing:"Изпратени",
    empty:"Няма намерени съобщения.",ready:"Функцията е включена.",restricted:"Избери разрешен обикновен чат, без режим за скриване.",disabled:"Плъгинът е изключен.",
    added:"Добавено само в черновата. Изпращането е ръчно.",tooLong:"Черновата не побира текста.",
    results:"Съвпадения в заредените съобщения",sample:"Извадка от заредената история (не от целия разговор)",
    count:"Заредени",from:"Получени",to:"Изпратени",texts:"С текст",
    noHistory:"Този чат няма заредени достъпни текстови съобщения.",
    calc:"Калкулатор",calculate:"Изчисли",expression:"Израз, например 12 * 3",bad:"Невалиден израз"},
  en:{heading:"🧩 Built-in plugins · Stage 1",hint:"Only currently loaded, non-secret data. Off by default. Never auto-send.",
    titles:["Quick replies","Message filtering","Message statistics","Emoji picker"],
    insert:"Insert into draft",filter:"Filter",stats:"Show statistics",
    query:"Search loaded messages",all:"All",incoming:"Incoming",outgoing:"Outgoing",
    empty:"No matching messages.",ready:"Plugin enabled.",restricted:"Select an allowed normal chat with privacy masking off.",disabled:"Plugin disabled.",
    added:"Inserted into draft only. Sending is manual.",tooLong:"Draft exceeds the limit.",
    results:"Matches among loaded messages",sample:"Sample of loaded history (not the whole chat)",
    count:"Loaded",from:"Incoming",to:"Outgoing",texts:"With text",
    noHistory:"No accessible loaded text messages in this chat.",
    calc:"Calculator",calculate:"Calculate",expression:"Expression, e.g. 12 * 3",bad:"Invalid expression"},
  ru:{heading:"🧩 Встроенные плагины · Этап 1",hint:"Только загруженные несекретные данные. По умолчанию выключены. Без автоотправки.",
    titles:["Быстрые ответы","Фильтр сообщений","Статистика сообщений","Эмодзи"],
    insert:"Вставить в черновик",filter:"Фильтровать",stats:"Показать статистику",
    query:"Поиск по загруженным сообщениям",all:"Все",incoming:"Входящие",outgoing:"Исходящие",
    empty:"Совпадений нет.",ready:"Плагин включён.",restricted:"Выберите доступный обычный чат без маскировки.",disabled:"Плагин выключен.",
    added:"Только вставлено в черновик. Отправка вручную.",tooLong:"Превышен размер черновика.",
    results:"Совпадения в загруженных сообщениях",sample:"Выборка загруженной истории (не весь чат)",
    count:"Загружено",from:"Входящие",to:"Исходящие",texts:"С текстом",
    noHistory:"Нет доступных загруженных текстов.",
    calc:"Калькулятор",calculate:"Вычислить",expression:"Выражение, например 12 * 3",bad:"Неверное выражение"}
};
function locale() {return selectLocale(window.DyrakI18n?.locale);}
const lang=()=>languages[locale()];
const byId=id=>document.getElementById(id);
export function mountBuiltins(){
  const panel=byId("builtin-plugins-panel");
  if(!panel)return null;
  const enabled=new Set();
  const results=byId("builtin-results"),status=byId("builtin-status");
  const ctx=()=>window.DyrakBuiltInContext;
  function clearOutput(){
    results.replaceChildren();
    byId("builtin-filter-query").value="";
    status.textContent="";
    byId("builtin-calc-result").textContent="";
    byId("builtin-calc-insert").disabled=true;
  }
  function allowed(id){return enabled.has(id)&&ctx()?.available()===true;}
  function refresh(){
    const available=ctx()?.available()===true;
    for(const entry of [...BUILTIN_STAGE1,{id:"legacy-098"}]) {
      const field=byId("builtin-enable-"+entry.id.slice(-3));
      field.checked=enabled.has(entry.id);
      field.disabled=!available;
    }
    byId("builtin-reply-apply").disabled=!allowed("legacy-011");
    byId("builtin-filter-apply").disabled=!allowed("legacy-012");
    byId("builtin-stats-apply").disabled=!allowed("legacy-013");
    byId("builtin-calc-apply").disabled=!allowed("legacy-098");
    byId("builtin-calc-insert").disabled=!allowed("legacy-098") || !byId("builtin-calc-result").textContent;
    for(const button of byId("builtin-emoji-grid").querySelectorAll("button"))
      button.disabled=!allowed("legacy-082");
    if(!available)results.replaceChildren();
  }
  function setText(){
    const words=lang();
    byId("builtin-title").textContent=words.heading;
    byId("builtin-hint").textContent=words.hint;
    byId("builtin-reply-caption").textContent=words.titles[0];
    byId("builtin-toggles").setAttribute("aria-label",words.heading);
    panel.setAttribute("aria-label",words.heading);
    byId("builtin-emoji-grid").setAttribute("aria-label",words.titles[3]);
    byId("builtin-reply-choice").setAttribute("aria-label",words.titles[0]);
    byId("builtin-filter-direction").setAttribute("aria-label",words.filter);
    byId("builtin-reply-apply").textContent=words.insert;
    byId("builtin-filter-apply").textContent=words.filter;
    byId("builtin-stats-apply").textContent=words.stats;
    byId("builtin-label-098").textContent=words.calc;
    byId("builtin-calc-caption").textContent=words.expression;
    byId("builtin-calc-expression").setAttribute("aria-label",words.expression);
    byId("builtin-calc-apply").textContent=words.calculate;
    byId("builtin-calc-insert").textContent=words.insert;
    byId("builtin-filter-query").placeholder=words.query;
    byId("builtin-filter-query").setAttribute("aria-label",words.query);
    const fields=["all","incoming","outgoing"];
    const select=byId("builtin-filter-direction");
    for(let i=0;i<fields.length;i++)select.options[i].textContent=words[fields[i]];
    for(let i=0;i<BUILTIN_STAGE1.length;i++)
      byId("builtin-label-"+BUILTIN_STAGE1[i].id.slice(-3)).textContent=words.titles[i];
    const dropdown=byId("builtin-reply-choice");
    const chosen=dropdown.selectedIndex;
    dropdown.replaceChildren();
    QUICK_REPLIES[locale()].forEach((value,i)=>{
      const option=document.createElement("option");option.value=String(i);option.textContent=value;
      dropdown.append(option);
    });
    dropdown.selectedIndex=chosen>=0&&chosen<dropdown.options.length?chosen:0;
    refresh();
  }
  function addToDraft(text,pluginId) {
    if(!allowed(pluginId)) {status.textContent=lang().restricted;return;}
    try{
      if(ctx()?.appendDraftText(text)!==true)throw Error("Unavailable");
      status.textContent=lang().added;
    }catch{status.textContent=lang().tooLong;}
  }
  [...BUILTIN_STAGE1,{id:"legacy-098"}].forEach((plugin)=>{
    const field=byId("builtin-enable-"+plugin.id.slice(-3));
    field.addEventListener("change",()=>{
      if(ctx()?.available()!==true){field.checked=false;return;}
      if(field.checked)enabled.add(plugin.id);else enabled.delete(plugin.id);
      clearOutput();refresh();
      status.textContent=field.checked?lang().ready:lang().disabled;
    });
  });
  byId("builtin-reply-apply").addEventListener("click",()=>{
    if(!allowed("legacy-011"))return;
    addToDraft(quickReply(Number(byId("builtin-reply-choice").value),locale()),"legacy-011");
  });
  byId("builtin-filter-apply").addEventListener("click",()=>{
    if(!allowed("legacy-012")){status.textContent=lang().restricted;return;}
    const snapshot=ctx().loadedTextMessages();
    const matches=filterLoadedMessages(snapshot,{
      query:byId("builtin-filter-query").value,
      direction:byId("builtin-filter-direction").value
    });
    results.replaceChildren();
    const title=document.createElement("p");
    title.textContent=lang().results+": "+matches.length+" · "+lang().sample;
    results.append(title);
    for(const msg of matches){
      const row=document.createElement("article");
      const heading=document.createElement("small");
      heading.textContent=(msg.is_outgoing?lang().to:lang().from)+" · #"+msg.id;
      const body=document.createElement("div");body.textContent=msg.text;
      row.append(heading,body);results.append(row);
    }
    if(!matches.length){const empty=document.createElement("p");empty.textContent=lang().empty;results.append(empty);}
    status.textContent=lang().sample;
  });
  byId("builtin-stats-apply").addEventListener("click",()=>{
    if(!allowed("legacy-013")){status.textContent=lang().restricted;return;}
    const s=summarizeLoadedMessages(ctx().loadedTextMessages());
    results.replaceChildren();
    const p=document.createElement("p");
    p.textContent=lang().count+": "+s.loaded+" · "+lang().from+": "+s.incoming+
      " · "+lang().to+": "+s.outgoing+" · "+lang().texts+": "+s.text+
      " · "+lang().sample;
    results.append(p);
    status.textContent=s.loaded?lang().sample:lang().noHistory;
  });
  const expr=byId("builtin-calc-expression");
  const calculate=()=>{
    byId("builtin-calc-result").textContent="";
    byId("builtin-calc-insert").disabled=true;
    if(!allowed("legacy-098")) {status.textContent=lang().restricted;return;}
    try{
      const answer=calculateBasic(expr.value);
      byId("builtin-calc-result").textContent=answer;
      byId("builtin-calc-insert").disabled=false;
      status.textContent="";
    }catch{status.textContent=lang().bad;}
  };
  expr.addEventListener("input",()=>{
    byId("builtin-calc-result").textContent="";
    byId("builtin-calc-insert").disabled=true;
  });
  byId("builtin-calc-apply").addEventListener("click",calculate);
  byId("builtin-calc-insert").addEventListener("click",()=>{
    if(!allowed("legacy-098"))return;
    const value=byId("builtin-calc-result").textContent;
    if(value)addToDraft(value,"legacy-098");
  });
  const emojis=byId("builtin-emoji-grid");
  EMOJI_SET.forEach((emoji,index)=>{
    const button=document.createElement("button");
    button.type="button";button.textContent=emoji;
    button.setAttribute("aria-label","Emoji "+emoji);
    button.addEventListener("click",()=>addToDraft(selectEmoji(index),"legacy-082"));
    emojis.append(button);
  });
  function noteChatChange(){clearOutput();refresh();}
  function reset(){
    enabled.clear();
    panel.open=false;
    clearOutput();
    refresh();
  }
  window.DyrakBuiltInPlugins=Object.freeze({reset,noteChatChange,refresh});
  window.addEventListener?.("dyrakdgram:languagechange",setText);
  setText();
  return {reset,noteChatChange,refresh};
}
if(typeof document!=="undefined"){
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mountBuiltins,{once:true});
  else mountBuiltins();
}
