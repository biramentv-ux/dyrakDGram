// MIT, independently implemented offline Telegram export recovery.
// No session files, Telegram credential inspection, network or filesystem traversal.
export const RECOVERY_LIMITS = Object.freeze({
  maxFileBytes: 8 * 1024 * 1024, maxFiles: 12,
  maxScanEntries: 3000, maxMessages: 10000, maxTDLibMessages: 300,
  maxText: 8192
});
const clean = (value, limit = RECOVERY_LIMITS.maxText) =>
  String(value ?? "").replace(/[\u0000-\u0008\u000b\u000e-\u001f\u007f]/g, "").slice(0, limit);
const plain = value => Array.isArray(value)
  ? value.map(piece => typeof piece === "string" ? piece : (piece && typeof piece === "object" ? piece.text || "" : "")).join("")
  : (typeof value === "string" ? value : "");
const validId = id => (typeof id === "string" && /^\d{1,20}$/.test(id)) ||
  (Number.isSafeInteger(id) && id >= 0);
const lowerExt = filename => String(filename || "").toLowerCase().split(".").pop();
export function safeMediaReference(value) {
  if (typeof value !== "string" || value.length > 300 || !value) return "";
  const parts = value.replace(/\\/g,"/").split("/");
  if (parts.some(s => s === "" || s === "." || s === "..") ||
      value.startsWith("/") || /^[A-Za-z]:/.test(value) ||
      /[\u0000-\u001f\u007f?#]/.test(value) ||
      /^(?:https?|file|javascript|data):/i.test(value)) return "";
  return clean(value,300);
}
const mediaFields=["photo","file","thumbnail","media","voice_message","video_file","audio_file","sticker_emoji"];
function normalizeExportMessage(msg,chat) {
  if (!msg || typeof msg !== "object" || Array.isArray(msg) || !validId(msg.id)) return null;
  const text=clean(plain(msg.text ?? msg.text_entities),RECOVERY_LIMITS.maxText);
  const media=mediaFields.map(k=>[k,safeMediaReference(msg[k])]).filter(([,v])=>v).map(([field,path])=>({field,path}));
  const date=clean(typeof msg.date==="string"?msg.date:"",64);
  return {source:"export",chat:clean(chat,160),id:String(msg.id),date,
    sender:clean(msg.from || msg.actor || "",160),text,media};
}
export function parseTelegramJSON(source) {
  if (typeof source!=="string" || new TextEncoder().encode(source).length>RECOVERY_LIMITS.maxFileBytes)
    throw Error("Telegram JSON надвишава 8 MiB.");
  const root=JSON.parse(source);
  if (!root || typeof root!=="object" || Array.isArray(root))
    throw Error("Невалиден Telegram JSON export.");
  const collections = Array.isArray(root.messages) ? [root] :
    Array.isArray(root.chats?.list) ? root.chats.list : [];
  if (!collections.length) throw Error("Липсва Telegram messages или chats.list.");
  let rows=[];
  for(const chat of collections) {
    if(!Array.isArray(chat?.messages)) continue;
    const chatName=chat.name||chat.title||"Telegram export";
    for(const entry of chat.messages) {
      if(rows.length>=RECOVERY_LIMITS.maxMessages)
        throw Error("Лимит: 10 000 съобщения на импорт.");
      const row=normalizeExportMessage(entry,chatName);
      if(row)rows.push(row);
    }
  }
  return rows;
}
const ENTITIES=Object.freeze({
  amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:" ",hellip:"…",
  mdash:"—",ndash:"–",bull:"•",copy:"©"
});
function unescapeHtml(value) {
  return String(value).replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,12});/gi,(whole,code)=>{
    if(code[0]==="#"){
      const n=code[1].toLowerCase()==="x"?parseInt(code.slice(2),16):parseInt(code.slice(1),10);
      return n>0 && n<=0x10ffff && !(n>=0xd800 && n<=0xdfff)
        ? String.fromCodePoint(n):"";
    }
    return ENTITIES[code.toLowerCase()]??whole;
  });
}
function stripHtml(value) {
  return clean(unescapeHtml(String(value)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,"")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi,"")
    .replace(/<br\s*\/?>/gi,"\n")
    .replace(/<\/p\s*>/gi,"\n")
    .replace(/<[^>]*>/g,"")),RECOVERY_LIMITS.maxText).trim();
}
function htmlField(block, field) {
  const pattern=new RegExp('<(?:div|span)\\b[^>]*class=["\\x27][^"\\x27]*\\b'+field+'\\b[^"\\x27]*["\\x27][^>]*>([\\s\\S]*?)<\\/(?:div|span)>','i');
  return stripHtml((pattern.exec(block)||[])[1]||"");
}
export function parseTelegramHTML(source,name="messages.html") {
  if (typeof source!=="string" || new TextEncoder().encode(source).length>RECOVERY_LIMITS.maxFileBytes)
    throw Error("Telegram HTML надвишава 8 MiB.");
  // Intentionally *do not* parse untrusted HTML through the browser DOM:
  // remote images and iframes must never be fetched from archived content.
  if (!/\bmessage\b/i.test(source) || !/<html\b/i.test(source))
    throw Error("Не е разпознат Telegram HTML export.");
  const marker=/<div\b(?=[^>]*\bclass=["'][^"']*\bmessage\b[^"']*["'])(?=[^>]*\bid=["']message(\d+)["'])[^>]*>/gi;
  const markers=[...source.matchAll(marker)];
  if (markers.length>RECOVERY_LIMITS.maxMessages)
    throw Error("Лимит: 10 000 HTML съобщения.");
  const rows=[];
  for(let i=0;i<markers.length;i++) {
    const m=markers[i];
    const end=i+1<markers.length?markers[i+1].index:source.length;
    const block=source.slice(m.index,end);
    const date=/<(?:div|span)\b[^>]*\btitle=["']([^"']{1,100})["'][^>]*\bclass=["'][^"']*\bdate\b/i.exec(block)
      || /<(?:div|span)\b[^>]*\bclass=["'][^"']*\bdate\b[^"']*["'][^>]*\btitle=["']([^"']{1,100})["']/i.exec(block);
    const text=htmlField(block,"text");
    const sender=htmlField(block,"from_name");
    rows.push({source:"export-html",chat:clean(name,160),id:m[1],
      date:date?clean(unescapeHtml(date[1]),64):"",sender,text,media:[]});
  }
  if(!rows.length)throw Error("Telegram HTML не съдържа разпознати съобщения.");
  return rows;
}
export function scanSelectedFiles(fileList) {
  const files=Array.from(fileList||[]);
  if(files.length>RECOVERY_LIMITS.maxScanEntries)
    throw Error("Твърде много файлове. Избери по-малка папка.");
  let exports=[],media=[],ignored=0;
  const mediaExt=new Set(["jpg","jpeg","png","webp","gif","mp4","mov","webm","m4a","mp3","ogg","opus","wav","pdf"]);
  for(const file of files) {
    const path=String(file?.webkitRelativePath||file?.name||"");
    const norm=path.replace(/\\/g,"/");
    const segments=norm.toLowerCase().split("/");
    // Scan metadata only: never read local DB, credentials or sessions.
    if(!path || segments.some(s=>s==="tdata" || s==="telegramdesktop" ||
         s===".telegram" || s==="session" || s==="sessions") ||
         /\.(?:session|key|dat|db|sqlite|sqlite3|log|config|pem|p12)$/i.test(path)) {
      ignored++;continue;
    }
    if(!Number.isSafeInteger(file.size) || file.size<0) {ignored++;continue;}
    const ext=lowerExt(file.name);
    const item={name:clean(file.name,160),bytes:file.size,
      path:safeMediaReference(norm)||clean(file.name,160)};
    if(ext==="json" || ext==="html" || ext==="htm") exports.push(item);
    else if(mediaExt.has(ext))media.push(item);
    else ignored++;
  }
  return {exports,media,ignored,scanned:files.length};
}
export function normalizeTDLibPage(response,chatId) {
  if(!response || response["@type"]!=="messages" || !Array.isArray(response.messages))
    throw Error("Невалиден отговор от TDLib за история.");
  if(!Number.isSafeInteger(chatId)||chatId===0)throw Error("Невалиден chat ID.");
  return response.messages.filter(m=>m&&m.chat_id===chatId&&Number.isSafeInteger(m.id)&&m.id>0 &&
      m.can_be_saved !== false && m.is_secret !== true &&
      !["messageExpiredPhoto","messageExpiredVideo"].includes(m.content?.["@type"]))
    .map(m=>{
      const c=m.content||{};
      const text=clean(c["@type"]==="messageText"?c.text?.text : c.caption?.text,RECOVERY_LIMITS.maxText);
      const mediaName=c.document?.file_name||c.audio?.file_name||c.video?.file_name||"";
      return {source:"tdlib",chat:String(chatId),id:String(m.id),
        date:Number.isSafeInteger(m.date)&&m.date>0&&m.date<=4102444800
          ?new Date(m.date*1000).toISOString():"",
        sender:"",text,media:mediaName?[{field:"name",path:clean(mediaName,160)}]:[]};
    });
}
export function filterRecoveryRows(rows,query) {
  const term=clean(query,160).toLocaleLowerCase().trim();
  return term ? rows.filter(r=>[r.chat,r.sender,r.text,r.date].some(s=>String(s||"").toLocaleLowerCase().includes(term))) : rows;
}
export function exportRecoveryJSON(rows,scan=null) {
  const inventory=scan?{
    scanned:scan.scanned,ignored:scan.ignored,
    exports:scan.exports,media:scan.media
  }:null;
  return JSON.stringify({format:"dyrakdgram-recovery-1",note:"Local evidence only; not restored to Telegram",
    count:rows.length,messages:rows,inventory},null,2);
}
export function exportRecoveryCSV(rows) {
  const q=v=>'"'+String(v??"").replace(/\r?\n/g," ").replace(/"/g,'""')
    .replace(/^(\s*[=+\-@\t\r])/,"'$1")+'"';
  const columns=["source","chat","id","date","sender","text","media"];
  return "\uFEFF"+columns.join(",")+"\r\n"+rows.map(row=>columns.map(c=>
    q(c==="media"?(row.media||[]).map(x=>x.path).join("; "):row[c])).join(",")).join("\r\n")+"\r\n";
}
