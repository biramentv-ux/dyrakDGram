// Read-only catalog. Showing a manifest entry never grants execution permission.
import {FULL_CATALOG} from "./full_catalog_registry.js";
const strings={
 bg:{head:"🧩 Каталог · Всички 105 идеи",hint:"Каталогът показва реален статус, не инсталира разширения. Вградени функции се включват само от собствените им панели.",
  search:"Търси име или номер",all:"Всички",implemented:"Реализирани на ниво код",planned:"За реализация",blocked:"Изискват решение / ограничени",show:"Покажи",existing:"Има изходен код",stage4:"Етап 4 · изходен код",stage5:"Етап 5 · само Web/Desktop код",pending:"Още не е реализиран",restricted:"Не може да се активира",missing:"Нужна е спецификация",results:"Резултати",open:"Отвори панела"},
 en:{head:"🧩 Catalog · All 105 ideas",hint:"Catalog entries show actual implementation state. They do not install plugins or grant permissions.",
  search:"Search name or number",all:"All",implemented:"Source implementations",planned:"Not implemented",blocked:"Blocked/needs definition",show:"Show",existing:"Source implemented",stage4:"Stage 4 source",stage5:"Stage 5 · Web/Desktop source only",pending:"Not implemented",restricted:"Unavailable",missing:"Needs specification",results:"Results",open:"Open panel"},
 ru:{head:"🧩 Каталог · Все 105 идей",hint:"Каталог отображает фактический статус, но не устанавливает плагины и не выдаёт разрешения.",
  search:"Поиск по имени или номеру",all:"Все",implemented:"Есть код",planned:"Ещё не реализовано",blocked:"Недоступно/нужна спецификация",show:"Показать",existing:"Исходный код",stage4:"Код этапа 4",stage5:"Этап 5 · только Web/Desktop",pending:"Не реализовано",restricted:"Недоступно",missing:"Требует спецификации",results:"Результаты",open:"Открыть панель"}
};
const locale=()=>["bg","en","ru"].includes(window.DyrakI18n?.locale)?window.DyrakI18n.locale:"bg";
const t=key=>strings[locale()][key]||key;
const make=(tag,parent,value)=>{
 const n=document.createElement(tag);if(value!==undefined)n.textContent=value;
 if(parent)parent.append(n);return n;
};
const blocked=record=>["server_enforced_not_implementable","needs_legal_or_platform_review",
  "requires_product_definition"].includes(record.lifecycle);
export function mountFullCatalog(){
 const panel=document.getElementById("full-catalog-panel");
 if(!panel)return null;
 const parent=document.getElementById("full-catalog-mount");
 const toolbar=make("div",parent);toolbar.className="full-catalog-toolbar";
 const search=make("input",toolbar);search.type="search";search.maxLength=80;
 const select=make("select",toolbar);
 for(const value of ["all","implemented","planned","blocked"]){
  const option=make("option",select,value);option.value=value;
 }
 const status=make("p",parent);status.setAttribute("role","status");
 const results=make("div",parent);results.className="full-catalog-results";
 function classify(entry){
  if(blocked(entry))return "blocked";
  return entry.has_source?"implemented":"planned";
 }
 function present(){
  panel.querySelector("summary").textContent=t("head");
  document.getElementById("full-catalog-hint").textContent=t("hint");
  search.placeholder=t("search");search.setAttribute("aria-label",t("search"));
  select.setAttribute("aria-label",t("show"));
  ["all","implemented","planned","blocked"].forEach((value,i)=>{
   select.options[i].textContent=t(value);
  });
  const q=search.value.toLocaleLowerCase().trim();
  const items=FULL_CATALOG.filter(e=>{
   return (select.value==="all"||classify(e)===select.value)&&
     (!q||e.name.toLocaleLowerCase().includes(q)||e.id.includes(q));
  });
  results.replaceChildren();
  status.textContent=t("results")+": "+items.length+"/105";
  for(const entry of items){
   const item=make("article",results);item.className="full-catalog-entry";
   make("strong",item,entry.id+" · "+entry.name);
   const lifecycle=entry.lifecycle;
   const label=blocked(entry)?(lifecycle==="requires_product_definition"?t("missing"):t("restricted")):
     lifecycle==="existing_source"?t("existing"):
     lifecycle==="source_implemented_stage5_webview"?t("stage5"):
     lifecycle==="stage4_source_candidate"?t("stage4"):t("pending");
   make("small",item,entry.category+" · "+label);
   if(entry.has_source){
    const target=entry.stage==="5A"?"stage5-panel":
       entry.stage==="4"?"stage4-panel":
       ["legacy-008"].includes(entry.id)?"template-manager":
       [11,12,13,82,98].some(n=>entry.id==="legacy-"+String(n).padStart(3,"0"))?
       "builtin-plugins-panel":"ten-pack-panel";
    const related=document.getElementById(target);
    if(related){
     const link=make("button",item,t("open"));link.type="button";
     link.addEventListener("click",()=>{
      related.open=true;related.scrollIntoView?.({behavior:"smooth",block:"center"});
     });
    }
   }
  }
 }
 search.addEventListener("input",present);
 select.addEventListener("change",present);
 window.addEventListener?.("dyrakdgram:languagechange",present);
 present();
 return Object.freeze({refresh:present});
}
if(typeof document!=="undefined"){
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mountFullCatalog,{once:true});
 else mountFullCatalog();
}
