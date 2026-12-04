// Stage 4: eight trusted offline utilities, each disabled by default.
// No Telegram privileges, personal data persistence, network, eval or OS hooks.
export const STAGE4_IDS=Object.freeze([
  "legacy-044","legacy-085","legacy-091","legacy-092",
  "legacy-096","legacy-100","legacy-103","legacy-105"
]);
export const STAGE4_TITLES=Object.freeze({
  bg:["Текстов редактор","Шеги","Бюджет","Разходи","Учене на думи","Речник","Напомняне за вода","Навици"],
  en:["Text editor","Jokes","Budget","Expenses","Word practice","Dictionary","Water reminder","Habits"],
  ru:["Текстовый редактор","Шутки","Бюджет","Расходы","Изучение слов","Словарь","Напоминание о воде","Привычки"]
});
const dictionaryRows=[
 ["hello","здравей","привет"],["thank you","благодаря","спасибо"],
 ["please","моля","пожалуйста"],["water","вода","вода"],
 ["message","съобщение","сообщение"],["friend","приятел","друг"],
 ["music","музика","музыка"],["computer","компютър","компьютер"],
 ["morning","сутрин","утро"],["night","нощ","ночь"],
 ["health","здраве","здоровье"],["time","време","время"]
];
export const OFFLINE_DICTIONARY=Object.freeze(dictionaryRows.map(
 ([en,bg,ru])=>Object.freeze({en,bg,ru})
));
export const OFFLINE_JOKES=Object.freeze({
 bg:Object.freeze(["Компютърът поиска почивка. Дадох му режим на заспиване.",
 "Програмистът си легнал рано. Времето за компилация не било съгласно.",
 "Писах списък със задачи. Сега имам задача да го намеря.",
 "Телефонът ми е умен. Батерията още не е убедена."]),
 en:Object.freeze(["My computer asked for a break. I put it to sleep.",
 "The programmer went to bed early. The compiler disagreed.",
 "I wrote a task list. Finding the list is now a task.",
 "My phone is smart. Its battery is unconvinced."]),
 ru:Object.freeze(["Компьютер попросил отдых. Я отправил его в сон.",
 "Программист лёг рано. Компилятор был против.",
 "Я написал список дел. Теперь надо его найти.",
 "Телефон умный. Батарея сомневается."])
});
const MAX_CENTS=10000000000;
function checkText(text,max){
 if(typeof text!=="string"||text.trim().length===0||
    [...text].length>max||/[\u0000-\u001f\u007f]/u.test(text))
   throw new Error("Invalid local input");
 return text.trim();
}
export function moneyToCents(text){
 if(typeof text!=="string"||!/^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/u.test(text))
   throw new Error("Invalid decimal amount");
 const [major,minor=""]=text.split(".");
 const value=Number(major)*100+Number(minor.padEnd(2,"0"));
 if(!Number.isSafeInteger(value)||value<0||value>MAX_CENTS)
   throw new Error("Amount out of range");
 return value;
}
export function centsToText(cents){
 if(!Number.isSafeInteger(cents)||Math.abs(cents)>MAX_CENTS)
   throw new Error("Amount out of range");
 const sign=cents<0?"-":"",value=Math.abs(cents);
 return sign+Math.floor(value/100)+"."+(value%100).toString().padStart(2,"0");
}
export function lookupWord(word){
 const query=checkText(word,50).toLocaleLowerCase();
 return OFFLINE_DICTIONARY.find(row=>Object.values(row).some(
  value=>value.toLocaleLowerCase()===query
 ))||null;
}
export function wordQuiz(index,locale="bg"){
 if(!Number.isSafeInteger(index)||index<0||index>=OFFLINE_DICTIONARY.length)
   throw new Error("Invalid quiz index");
 const row=OFFLINE_DICTIONARY[index];
 return Object.freeze({prompt:row.en,answer:row[["bg","en","ru"].includes(locale)?locale:"bg"]});
}
export function checkAnswer(entered,expected){
 if(typeof entered!=="string"||[...entered].length>80||typeof expected!=="string")
   throw new Error("Invalid answer");
 return entered.trim().toLocaleLowerCase()===expected.trim().toLocaleLowerCase();
}
export function jokeAt(index,locale="bg"){
 if(!Number.isSafeInteger(index)||index<0)throw new Error("Invalid joke");
 const list=OFFLINE_JOKES[locale]||OFFLINE_JOKES.bg;
 return list[index%list.length];
}
export function todayUtc(ms=Date.now()){
 if(!Number.isFinite(ms)||ms<0||ms>8640000000000000)throw new Error("Invalid date");
 return new Date(ms).toISOString().slice(0,10);
}
export class Stage4Session{
 constructor(){this.reset();}
 reset(){
  this.grants=new Set();
  this.document="";this.budgetCents=0;this.expenses=[];
  this.habits=[];this.waterDueAt=null;this.waterInterval=0;
  this.counter=0;this.jokeIndex=0;this.quizIndex=0;
 }
 enabled(id){return this.grants.has(id);}
 setEnabled(id,enabled){
  if(!STAGE4_IDS.includes(id)||typeof enabled!=="boolean")throw new Error("Unknown extension");
  if(enabled)this.grants.add(id);
  else{
   this.grants.delete(id);
   if(id==="legacy-044")this.document="";
   if(id==="legacy-091")this.budgetCents=0;
   if(id==="legacy-092")this.expenses=[];
   if(id==="legacy-103"){this.waterDueAt=null;this.waterInterval=0;}
   if(id==="legacy-105")this.habits=[];
  }
 }
 require(id){if(!this.enabled(id))throw new Error("Extension is disabled");}
 setDocument(text){
  this.require("legacy-044");
  if(typeof text!=="string"||[...text].length>6000||
    /[\u0000-\u0008\u000b-\u001f\u007f]/u.test(text))throw new Error("Document too large");
  this.document=text;return this.document;
 }
 setBudget(text){
  this.require("legacy-091");
  this.budgetCents=moneyToCents(text);
  return this.budgetCents;
 }
 addExpense(name,amount){
  this.require("legacy-092");
  if(this.expenses.length>=64)throw new Error("Expense limit");
  const cents=moneyToCents(amount);
  if(cents===0)throw new Error("Zero expense");
  if(this.expenses.reduce((total,row)=>total+row.cents,0)+cents>MAX_CENTS)
    throw new Error("Total expense limit");
  const item=Object.freeze({id:++this.counter,name:checkText(name,80),cents});
  this.expenses.push(item);
  return item;
 }
 removeExpense(id){
  this.require("legacy-092");
  const ix=this.expenses.findIndex(x=>x.id===id);
  if(ix<0)throw new Error("Unknown expense");
  this.expenses.splice(ix,1);
 }
 budgetSummary(){
  if(!this.enabled("legacy-091")&&!this.enabled("legacy-092"))
   throw new Error("Finance tools disabled");
  const spent=this.enabled("legacy-092")?this.expenses.reduce((a,x)=>a+x.cents,0):0;
  return Object.freeze({
   budget:this.enabled("legacy-091")?this.budgetCents:null,
   spent,remaining:this.enabled("legacy-091")?this.budgetCents-spent:null,
   count:this.enabled("legacy-092")?this.expenses.length:0
  });
 }
 scheduleWater(minutes,now=Date.now()){
  this.require("legacy-103");
  if(!Number.isSafeInteger(minutes)||minutes<5||minutes>240||
    !Number.isSafeInteger(now)||now<0)throw new Error("Water interval out of bounds");
  this.waterInterval=minutes;
  this.waterDueAt=now+minutes*60000;
  return this.waterDueAt;
 }
 waterStatus(now=Date.now()){
  this.require("legacy-103");
  if(!Number.isFinite(now)||now<0)throw new Error("Invalid time");
  return Object.freeze({scheduled:this.waterDueAt!==null,
    due:this.waterDueAt!==null&&now>=this.waterDueAt,
    minutesLeft:this.waterDueAt===null?null:Math.max(0,Math.ceil((this.waterDueAt-now)/60000))});
 }
 addHabit(name){
  this.require("legacy-105");
  if(this.habits.length>=20)throw new Error("Habit limit");
  const item={id:++this.counter,name:checkText(name,80),days:[]};
  this.habits.push(item);return Object.freeze({...item,days:[]});
 }
 toggleHabit(id,day=todayUtc()){
  this.require("legacy-105");
  if(!/^\d{4}-\d{2}-\d{2}$/u.test(day))throw new Error("Invalid day");
  const row=this.habits.find(x=>x.id===id);
  if(!row)throw new Error("Unknown habit");
  const index=row.days.indexOf(day);
  if(index>=0)row.days.splice(index,1);
  else row.days.push(day);
  // Keep the last 31 completion dates. No historical medical profiling.
  row.days=row.days.slice(-31);
  return index<0;
 }
 removeHabit(id){
  this.require("legacy-105");
  const index=this.habits.findIndex(x=>x.id===id);
  if(index<0)throw new Error("Unknown habit");
  this.habits.splice(index,1);
 }
 snapshot(collection){
  if(!["expenses","habits"].includes(collection))throw new Error("Unknown collection");
  this.require(collection==="expenses"?"legacy-092":"legacy-105");
  return this[collection].map(x=>Object.freeze({...x,
    ...(collection==="habits"?{days:Object.freeze([...x.days])}:{})}));
 }
}
