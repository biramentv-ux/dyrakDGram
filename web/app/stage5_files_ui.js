// First-party local media workbench for browser and desktop WebView.
// Every File is explicitly selected by the user; no Telegram media is read.
import {STAGE5_IDS,Stage5FileSession,IMAGE_OUTPUT_TYPES} from "./stage5_files_core.js";
const copy={
 bg:{title:"📂 Етап 5 · Файлове и мултимедия",hint:"Само избрани от теб локални файлове. Без качване, автоматично изпращане или постоянен достъп. Изчиства се при смяна на чат/акаунт.",locked:"Отвори разрешен обикновен чат.",pick:"Избери локални файлове (до 12 × 24 MB)",filter:"Филтър",all:"Всички",audio:"Аудио",video:"Видео",image:"Изображения",other:"Други",preview:"Пусни локално",convert:"Конвертирай изображение",remove:"Премахни",empty:"Няма избрани файлове.",done:"Обновено локално.",invalid:"Невалиден или прекалено голям файл.",unsupported:"Форматът не се поддържа от браузъра.",label:["Мениджър на избрани файлове","Аудио плейър","Видео плейър","Конвертор на изображения","Организатор и филтри"],format:"Изходен формат"},
 en:{title:"📂 Stage 5 · Files and media",hint:"Only files you explicitly choose. No upload, automatic sending or persistent file access. Cleared when chat/account changes.",locked:"Open an allowed regular chat.",pick:"Choose local files (up to 12 × 24 MB)",filter:"Filter",all:"All",audio:"Audio",video:"Video",image:"Images",other:"Other",preview:"Play locally",convert:"Convert image",remove:"Remove",empty:"No selected files.",done:"Updated locally.",invalid:"Invalid or oversized file.",unsupported:"Browser does not support this format.",label:["Selected-file manager","Audio player","Video player","Image converter","Media filter"],format:"Output format"},
 ru:{title:"📂 Этап 5 · Файлы и медиа",hint:"Только явно выбранные файлы. Без загрузки, автоотправки или постоянного доступа. Очищается при смене чата/аккаунта.",locked:"Откройте разрешённый обычный чат.",pick:"Выбрать файлы (до 12 × 24 МБ)",filter:"Фильтр",all:"Все",audio:"Аудио",video:"Видео",image:"Изображения",other:"Другие",preview:"Открыть локально",convert:"Преобразовать изображение",remove:"Удалить",empty:"Файлы не выбраны.",done:"Обновлено локально.",invalid:"Некорректный или слишком большой файл.",unsupported:"Формат не поддерживается браузером.",label:["Менеджер выбранных файлов","Аудиоплеер","Видеоплеер","Конвертер изображений","Фильтр медиа"],format:"Формат результата"}
};
const locale=()=>["bg","en","ru"].includes(window.DyrakI18n?.locale)?window.DyrakI18n.locale:"bg";
const t=key=>copy[locale()][key]||key;
const node=(tag,parent,value)=>{
 const el=document.createElement(tag);
 if(value!==undefined)el.textContent=value;
 if(parent)parent.append(el);
 return el;
};
export function mountStage5(){
 const panel=document.getElementById("stage5-panel");
 const mount=document.getElementById("stage5-mount");
 const status=document.getElementById("stage5-status");
 if(!panel||!mount||!status)return null;
 const state=new Stage5FileSession(),bytes=new Map(),urls=new Set();
 const can=()=>window.DyrakBuiltInContext?.available()===true;
 let filter="all",generation=0,busy=false;
 const notice=key=>{status.textContent=t(key);};
 function releaseUrls(){
   for(const el of mount.querySelectorAll("audio,video"))el.pause();
   for(const url of urls)URL.revokeObjectURL(url);
   urls.clear();
 }
 function clear(){
   generation++;
   releaseUrls();bytes.clear();state.reset();filter="all";busy=false;
 }
 function reset(){
   clear();panel.open=false;status.textContent="";render();
 }
 async function convert(id,format){
   if(busy)return;
   const row=state.get(id),file=bytes.get(id),epoch=generation;
   if(!can()||!row||!file||!state.canUse("legacy-059",row)||
      !IMAGE_OUTPUT_TYPES.includes(format)){notice("invalid");return;}
   if(typeof createImageBitmap!=="function"){notice("unsupported");return;}
   busy=true;
   let bitmap;
   try{
     bitmap=await createImageBitmap(file);
     const width=bitmap.width,height=bitmap.height;
     if(!width||!height||width>4096||height>4096||width*height>16000000)
       throw Error("Image dimensions limit");
     if(epoch!==generation||!can()||!state.canUse("legacy-059",row))return;
     const canvas=document.createElement("canvas");
     canvas.width=width;canvas.height=height;
     const ctx=canvas.getContext("2d",{alpha:format!=="image/jpeg"});
     if(!ctx)throw Error("Canvas unavailable");
     if(format==="image/jpeg"){ctx.fillStyle="#ffffff";ctx.fillRect(0,0,width,height);}
     ctx.drawImage(bitmap,0,0);
     const result=await new Promise(resolve=>canvas.toBlob(resolve,format,0.87));
     canvas.width=0;canvas.height=0;
     if(!result||result.type!==format||result.size>24000000)throw Error("Invalid output");
     if(epoch!==generation||!can()||!state.canUse("legacy-059",row))return;
     const url=URL.createObjectURL(result);urls.add(url);
     const link=document.createElement("a");
     const ext=format==="image/jpeg"?"jpg":format.split("/")[1];
     link.href=url;link.download="dyrak-local-image."+ext;
     link.click();
     setTimeout(()=>{if(urls.delete(url))URL.revokeObjectURL(url);},30000);
     notice("done");
   }catch{if(epoch===generation)notice("invalid");}
   finally{bitmap?.close?.();busy=false;}
 }
 function render(){
   const available=can();
   const title=panel.querySelector("summary");title.textContent=t("title");
   document.getElementById("stage5-hint").textContent=available?t("hint"):t("locked");
   releaseUrls();mount.replaceChildren();
   const grants=node("div",mount);grants.className="stage5-grants";
   for(let i=0;i<STAGE5_IDS.length;i++){
     const id=STAGE5_IDS[i],label=node("label",grants);
     const check=node("input",label);check.type="checkbox";
     check.checked=available&&state.enabled(id);check.disabled=!available;
     check.dataset.pluginId=id;
     node("span",label,copy[locale()].label[i]);
     check.addEventListener("change",()=>{
       if(!can())return;
       state.enable(id,check.checked);
       if(!check.checked)generation++; // Invalidate any in-flight conversion on grant revocation.
       if(id==="legacy-028"&&!check.checked){generation++;bytes.clear();filter="all";}
       render();notice("done");
     });
   }
   if(!available||!state.enabled("legacy-028"))return;
   const picker=node("label",mount,t("pick"));
   const field=node("input",picker);field.type="file";field.multiple=true;
   field.setAttribute("aria-label",t("pick"));
   field.addEventListener("change",()=>{
     if(!can())return;
     try{
       const inputFiles=Array.from(field.files||[]);
       const added=state.addFiles(inputFiles);
       added.forEach((row,i)=>bytes.set(row.id,inputFiles[i]));
       render();notice("done");
     }catch{field.value="";notice("invalid");}
   });
   if(state.enabled("legacy-060")){
     const label=node("label",mount,t("filter"));
     const select=node("select",label);
     for(const kind of ["all","audio","video","image","other"]){
       const option=node("option",select,t(kind));option.value=kind;
     }
     select.value=filter;
     select.addEventListener("change",()=>{filter=select.value;render();});
   }else filter="all";
   const rows=state.list(filter);
   if(rows.length===0)node("p",mount,t("empty"));
   for(const row of rows){
     const card=node("article",mount);card.className="stage5-record";
     node("strong",card,row.name);
     node("small",card,row.kind+" · "+(row.size/1048576).toFixed(2)+" MB");
     const remove=node("button",card,t("remove"));remove.type="button";
     remove.addEventListener("click",()=>{
       if(!can())return;
       state.remove(row.id);bytes.delete(row.id);generation++;render();notice("done");
     });
     const previewId=row.kind==="audio"?"legacy-051":"legacy-052";
     if(state.canUse(previewId,row)){
       const start=node("button",card,t("preview"));start.type="button";
       const playerBox=node("div",card);playerBox.className="stage5-player";
       start.addEventListener("click",()=>{
         if(!can()||!state.canUse(previewId,row))return;
         releaseUrls();playerBox.replaceChildren();
         const file=bytes.get(row.id);if(!file)return;
         const url=URL.createObjectURL(file);urls.add(url);
         const player=node(row.kind==="audio"?"audio":"video",playerBox);
         player.controls=true;player.preload="none";player.src=url;
         player.setAttribute("aria-label",row.name);
         player.addEventListener("error",()=>notice("unsupported"),{once:true});
       });
     }
     if(state.canUse("legacy-059",row)){
       const format=node("select",card);format.setAttribute("aria-label",t("format"));
       for(const mime of IMAGE_OUTPUT_TYPES){
         const option=node("option",format,mime.split("/")[1].toUpperCase());option.value=mime;
       }
       const button=node("button",card,t("convert"));button.type="button";
       button.addEventListener("click",()=>void convert(row.id,format.value));
     }
   }
 }
 const api=Object.freeze({
   reset,noteChatChange:reset,
   refresh:()=>{if(!can()&&state.grants.size)reset();else render();}
 });
 window.DyrakStage5=api;
 panel.addEventListener("toggle",()=>{if(!panel.open&&state.grants.size)reset();});
 window.addEventListener?.("dyrakdgram:languagechange",render);
 render();return api;
}
if(typeof document!=="undefined"){
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mountStage5,{once:true});
 else mountStage5();
}
