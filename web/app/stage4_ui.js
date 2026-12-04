// Trusted first-party offline stage-four controls, no HTML parsing or TDLib API.
import {STAGE4_IDS,STAGE4_TITLES,Stage4Session,OFFLINE_DICTIONARY,
  lookupWord,wordQuiz,checkAnswer,jokeAt,centsToText} from "./stage4_core.js";
const messages={
 bg:{head:"🧩 Етап 4 · Още 8 полезни функции",hint:"Без автоматично изпращане или съхранение. Локалните данни се изтриват при смяна на чат, акаунт или скриване.",
  locked:"Отвори обикновен чат, за да включиш функция.",save:"Запази",joke:"Следваща шега",doc:"Локален текст (до 6000 знака)",
  budget:"Бюджет (напр. 100.00)",set:"Задай",expense:"Разход",amount:"Сума (напр. 5.20)",add:"Добави",
  delete:"Изтрий",spent:"Изразходвано",remain:"Остава",quiz:"Нова дума",answer:"Твоят превод",check:"Провери",
  correct:"Правилен отговор",wrong:"Опитай отново",word:"Потърси дума на BG/EN/RU",search:"Потърси",notfound:"Няма я в малкия офлайн речник.",
  water:"Интервал в минути (5–240)",start:"Старт",refresh:"Провери",due:"Време е за вода 💧",minutes:"Минути остават",
  habit:"Нов навик",today:"За днес",completed:"Отметнато",notcompleted:"Не е отметнато",
  invalid:"Невалидни данни или няма разрешение.",done:"Обновено само локално.",empty:"Няма записи"},
 en:{head:"🧩 Stage 4 · Eight more utilities",hint:"No automatic sending or storage. Local data is erased on chat/account switch or privacy masking.",
  locked:"Open an ordinary chat to enable a tool.",save:"Save",joke:"Next joke",doc:"Local text (up to 6000 characters)",
  budget:"Budget (e.g. 100.00)",set:"Set",expense:"Expense",amount:"Amount (e.g. 5.20)",add:"Add",
  delete:"Delete",spent:"Spent",remain:"Remaining",quiz:"Next word",answer:"Your translation",check:"Check",
  correct:"Correct answer",wrong:"Try again",word:"Look up BG/EN/RU word",search:"Look up",notfound:"Not in the small offline dictionary.",
  water:"Interval in minutes (5–240)",start:"Start",refresh:"Check",due:"Time for water 💧",minutes:"Minutes remaining",
  habit:"New habit",today:"Today",completed:"Completed",notcompleted:"Not completed",
  invalid:"Invalid input or permission unavailable.",done:"Updated locally only.",empty:"No entries"},
 ru:{head:"🧩 Этап 4 · Ещё 8 инструментов",hint:"Без автоотправки и хранения. Данные удаляются при смене чата, аккаунта или маскировке.",
  locked:"Откройте обычный чат для включения инструмента.",save:"Сохранить",joke:"Следующая шутка",doc:"Локальный текст (до 6000 знаков)",
  budget:"Бюджет (напр. 100.00)",set:"Задать",expense:"Расход",amount:"Сумма (напр. 5.20)",add:"Добавить",
  delete:"Удалить",spent:"Потрачено",remain:"Осталось",quiz:"Новое слово",answer:"Ваш перевод",check:"Проверить",
  correct:"Правильный ответ",wrong:"Попробуйте ещё",word:"Поиск слова BG/EN/RU",search:"Поиск",notfound:"Нет в небольшом офлайн-словаре.",
  water:"Интервал минут (5–240)",start:"Начать",refresh:"Проверить",due:"Время пить воду 💧",minutes:"Минут осталось",
  habit:"Новая привычка",today:"Сегодня",completed:"Отмечено",notcompleted:"Не отмечено",
  invalid:"Недопустимые данные или нет разрешения.",done:"Изменено только локально.",empty:"Нет записей"}
};
function currentLocale(){return ["bg","en","ru"].includes(window.DyrakI18n?.locale)?window.DyrakI18n.locale:"bg";}
const say=key=>messages[currentLocale()][key]||key;
const make=(tag,parent,value)=>{
 const n=document.createElement(tag);if(value!==undefined)n.textContent=value;
 if(parent)parent.append(n);return n;
};
const action=(parent,text,fn)=>{
 const b=make("button",parent,text);b.type="button";b.addEventListener("click",fn);return b;
};
const input=(parent,label,max,area=false)=>{
 const wrap=make("label",parent,label);
 const i=make(area?"textarea":"input",wrap);
 i.setAttribute("aria-label",label);i.maxLength=max;
 return i;
};
export function mountStage4(){
 const panel=document.getElementById("stage4-panel");
 if(!panel)return null;
 const target=document.getElementById("stage4-mount");
 const state=new Stage4Session();
 const ctx=()=>window.DyrakBuiltInContext;
 const available=()=>ctx()?.available()===true;
 const allowed=id=>available()&&state.enabled(id);
 let timer=null;
 const cancelTimer=()=>{if(timer!==null){clearTimeout(timer);timer=null;}};
 const report=document.getElementById("stage4-report");
 function notice(text){report.textContent=text;}
 function run(id,fn){
  if(!allowed(id)){notice(say("locked"));return;}
  try{fn();}catch{notice(say("invalid"));}
 }
 function render(){
  const local=currentLocale();
  panel.querySelector("summary").textContent=messages[local].head;
  document.getElementById("stage4-hint").textContent=available()?say("hint"):say("locked");
  target.replaceChildren();
  STAGE4_IDS.forEach((id,index)=>{
   const section=make("section",target);section.className="stage4-item";
   const checkLabel=make("label",section);
   const grant=make("input",checkLabel);grant.type="checkbox";
   grant.dataset.pluginId=id;grant.checked=allowed(id);grant.disabled=!available();
   make("span",checkLabel,STAGE4_TITLES[local][index]);
   grant.addEventListener("change",()=>{
    if(!available())return;
    runGrant(id,grant.checked);
   });
   if(!allowed(id))return;
   const body=make("div",section);body.className="stage4-body";
   switch(id){
    case "legacy-044":{
     const field=input(body,say("doc"),6000,true);field.value=state.document;
     action(body,say("save"),()=>run(id,()=>{
      state.setDocument(field.value);notice(say("done"));
     }));
     break;
    }
    case "legacy-085":{
     const output=make("p",body,jokeAt(state.jokeIndex,local));
     action(body,say("joke"),()=>run(id,()=>{
      state.jokeIndex++;output.textContent=jokeAt(state.jokeIndex,currentLocale());
     }));
     break;
    }
    case "legacy-091":{
     const field=input(body,say("budget"),12);field.value=centsToText(state.budgetCents);
     action(body,say("set"),()=>run(id,()=>{
      state.setBudget(field.value);render();notice(say("done"));
     }));
     const summary=state.budgetSummary();
     make("output",body,say("remain")+": "+
       centsToText(summary.remaining===null?0:summary.remaining));
     break;
    }
    case "legacy-092":{
     const title=input(body,say("expense"),80),amount=input(body,say("amount"),12);
     action(body,say("add"),()=>run(id,()=>{
      state.addExpense(title.value,amount.value);render();notice(say("done"));
     }));
     const list=make("div",body);
     for(const row of state.snapshot("expenses")){
      const item=make("div",list);item.className="stage4-record";
      make("span",item,row.name+" · "+centsToText(row.cents));
      action(item,say("delete"),()=>run(id,()=>{
       state.removeExpense(row.id);render();
      }));
     }
     make("output",body,say("spent")+": "+centsToText(state.budgetSummary().spent));
     break;
    }
    case "legacy-096":{
     const question=wordQuiz(state.quizIndex%OFFLINE_DICTIONARY.length,local);
     make("p",body,question.prompt+" → "+local.toUpperCase());
     const guess=input(body,say("answer"),80),result=make("output",body);
     action(body,say("check"),()=>run(id,()=>{
      result.textContent=checkAnswer(guess.value,question.answer)?
       say("correct"):say("wrong");
     }));
     action(body,say("quiz"),()=>run(id,()=>{
      state.quizIndex++;render();
     }));
     break;
    }
    case "legacy-100":{
     const field=input(body,say("word"),50),result=make("output",body);
     action(body,say("search"),()=>run(id,()=>{
      const word=lookupWord(field.value);
      result.textContent=word?word.bg+" · "+word.en+" · "+word.ru:say("notfound");
     }));
     break;
    }
    case "legacy-103":{
     const minutes=input(body,say("water"),3);
     minutes.type="number";minutes.min="5";minutes.max="240";minutes.value=String(state.waterInterval||30);
     const output=make("output",body);
     const update=()=>{
      if(!allowed(id))return;
      const snapshot=state.waterStatus();
      output.textContent=!snapshot.scheduled?say("empty"):
       snapshot.due?say("due"):say("minutes")+": "+snapshot.minutesLeft;
      if(snapshot.due){panel.setAttribute("data-water-due","true");}
     };
     action(body,say("start"),()=>run(id,()=>{
      const interval=Number(minutes.value);
      state.scheduleWater(interval);
      cancelTimer();panel.removeAttribute("data-water-due");
      timer=setTimeout(()=>{
       timer=null;if(!allowed(id))return;
       panel.setAttribute("data-water-due","true");
       notice(say("due"));
       update();
      },interval*60000);
      update();
     }));
     action(body,say("refresh"),()=>run(id,update));
     update();
     break;
    }
    case "legacy-105":{
     const name=input(body,say("habit"),80);
     action(body,say("add"),()=>run(id,()=>{
      state.addHabit(name.value);render();notice(say("done"));
     }));
     for(const row of state.snapshot("habits")){
      const item=make("div",body);item.className="stage4-record";
      const today=new Date().toISOString().slice(0,10);
      make("span",item,row.name+" · "+(row.days.includes(today)?say("completed"):say("notcompleted")));
      action(item,say("today"),()=>run(id,()=>{
       state.toggleHabit(row.id);render();
      }));
      action(item,say("delete"),()=>run(id,()=>{
       state.removeHabit(row.id);render();
      }));
     }
     break;
    }
   }
  });
 }
 function runGrant(id,value){
  try{
   state.setEnabled(id,value);
   if(id==="legacy-103"&&!value){cancelTimer();panel.removeAttribute("data-water-due");}
   render();notice(say("done"));
  }catch{notice(say("invalid"));render();}
 }
 function reset(){
  cancelTimer();
  panel.removeAttribute("data-water-due");
  state.reset();panel.open=false;notice("");render();
 }
 const api=Object.freeze({reset,noteChatChange:reset,refresh:render});
 window.DyrakStage4=api;
 window.addEventListener?.("dyrakdgram:languagechange",render);
 render();return api;
}
if(typeof document!=="undefined"){
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mountStage4,{once:true});
 else mountStage4();
}
