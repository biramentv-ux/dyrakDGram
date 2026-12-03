// Trusted first-party UI utilities. Session-only, no Telegram message payloads,
// persistence, network, automatic send, dynamic code or filesystem access.
export const TEN_PACK = Object.freeze([
  ["legacy-017","Dark mode"],["legacy-018","Theme customizer"],
  ["legacy-019","Notification manager"],["legacy-020","Power saving"],
  ["legacy-022","Performance monitor"],["legacy-026","Quick launch"],
  ["legacy-042","Task manager"],["legacy-043","Note taking"],
  ["legacy-097","Flashcards"],["legacy-099","Unit converter"]
].map(([id,name])=>Object.freeze({id,name})));
export const ACCENTS=Object.freeze(["blue","violet","green"]);
export const CONVERSIONS=Object.freeze(["km-mi","mi-km","kg-lb","lb-kg","c-f","f-c"]);
const conversions=Object.freeze({
  "km-mi":v=>v*0.62137119223733,"mi-km":v=>v/0.62137119223733,
  "kg-lb":v=>v*2.2046226218488,"lb-kg":v=>v/2.2046226218488,
  "c-f":v=>v*9/5+32,"f-c":v=>(v-32)*5/9
});
export function convertUnit(value,mode){
  if(typeof value!=="string"||value.length>30||!Object.hasOwn(conversions,mode)||
     !/^\s*-?(?:\d{1,8})(?:\.\d{1,4})?\s*$/u.test(value))
    throw Error("Invalid unit conversion input");
  const number=Number(value);
  if(!Number.isFinite(number)||Math.abs(number)>100000000)
    throw Error("Unit input out of range");
  const result=conversions[mode](number);
  if(!Number.isFinite(result)||Math.abs(result)>1000000000)
    throw Error("Unit result out of range");
  return String(Number(result.toFixed(5)));
}
const limits=Object.freeze({"legacy-042":32,"legacy-043":16,"legacy-097":20});
const maxText=Object.freeze({"legacy-042":160,"legacy-043":300,"legacy-097":120});
function safeText(value,max){
  if(typeof value!=="string"||!value.trim()||[...value].length>max ||
      /[\u0000-\u001f\u007f]/u.test(value))
    throw Error("Empty, overly long or unsafe local text");
  return value.trim();
}
export class TenPackSession{
  constructor(){this.reset();}
  reset(){
    this.grants=new Set();
    this.theme="dark";this.accent="blue";this.economy=false;
    this.tasks=[];this.notes=[];this.cards=[];this.counter=0;
  }
  enabled(id){return this.grants.has(id);}
  setEnabled(id,enabled){
    if(!TEN_PACK.some(p=>p.id===id)||typeof enabled!=="boolean")
      throw Error("Unknown pack feature");
    if(enabled)this.grants.add(id);
    else {
      this.grants.delete(id);
      // Sensitive local data disappears when the individual grant is revoked.
      if(id==="legacy-042")this.tasks=[];
      if(id==="legacy-043")this.notes=[];
      if(id==="legacy-097")this.cards=[];
      if(id==="legacy-017")this.theme="dark";
      if(id==="legacy-018")this.accent="blue";
      if(id==="legacy-020")this.economy=false;
    }
  }
  require(id){if(!this.enabled(id))throw Error("Feature not granted");}
  setTheme(value){this.require("legacy-017");if(!["dark","light"].includes(value))throw Error("Invalid theme");this.theme=value;}
  setAccent(value){this.require("legacy-018");if(!ACCENTS.includes(value))throw Error("Invalid accent");this.accent=value;}
  setEconomy(enabled){this.require("legacy-020");if(typeof enabled!=="boolean")throw Error("Invalid economy value");this.economy=enabled;}
  addTask(text){this.require("legacy-042");return this.add("tasks","legacy-042",{text:safeText(text,160),done:false});}
  toggleTask(id){this.require("legacy-042");const row=this.tasks.find(x=>x.id===id);if(!row)throw Error("Unknown task");row.done=!row.done;}
  addNote(text){this.require("legacy-043");return this.add("notes","legacy-043",{text:safeText(text,300)});}
  addCard(front,back){
    this.require("legacy-097");
    return this.add("cards","legacy-097",{front:safeText(front,120),back:safeText(back,120)});
  }
  add(collection,id,data){
    this.require(id);
    if(this[collection].length>=limits[id])throw Error("In-memory item limit");
    const row={id:++this.counter,...data};
    this[collection].push(row);
    return Object.freeze({...row});
  }
  remove(collection,id){
    const plugin={"tasks":"legacy-042","notes":"legacy-043","cards":"legacy-097"}[collection];
    if(!plugin||!Number.isSafeInteger(id))throw Error("Unknown local item");
    this.require(plugin);
    const index=this[collection].findIndex(x=>x.id===id);
    if(index<0)throw Error("Unknown local item");
    this[collection].splice(index,1);
  }
  snapshot(collection){
    const plugin={"tasks":"legacy-042","notes":"legacy-043","cards":"legacy-097"}[collection];
    if(!plugin)throw Error("Unknown collection");
    this.require(plugin);
    return this[collection].map(x=>Object.freeze({...x}));
  }
}
