// First-party, session-only plugin utilities. No TDLib, IO, storage or auto-send.
// These four IDs are fixed to shared/plugins/legacy_catalog.json stage 1.
export const BUILTIN_STAGE1 = Object.freeze([
  Object.freeze({id:"legacy-011",name:"Quick replies",kind:"draft-only"}),
  Object.freeze({id:"legacy-012",name:"Message filtering",kind:"read-only-loaded"}),
  Object.freeze({id:"legacy-013",name:"Message statistics",kind:"read-only-loaded"}),
  Object.freeze({id:"legacy-082",name:"Emoji picker",kind:"draft-only"})
]);

export const QUICK_REPLIES = Object.freeze({
  bg:Object.freeze(["Здравей! 👋","Благодаря за съобщението.","Ще ти отговоря по-късно.","Получих информацията."]),
  en:Object.freeze(["Hello! 👋","Thanks for your message.","I'll reply later.","I received the information."]),
  ru:Object.freeze(["Привет! 👋","Спасибо за сообщение.","Отвечу позже.","Информацию получил."])
});
export const EMOJI_SET = Object.freeze(["😀","👍","❤️","😂","🎉","🙏","🔥","👋","✅","😊","💬","🚀"]);
const MAX_MESSAGES=500;
export function selectLocale(raw) {return Object.hasOwn(QUICK_REPLIES,raw)?raw:"bg";}
export function quickReply(index,locale="bg") {
  if(!Number.isSafeInteger(index)||index<0||index>=QUICK_REPLIES.bg.length)
    throw Error("Unknown quick reply");
  return QUICK_REPLIES[selectLocale(locale)][index];
}
export function selectEmoji(index) {
  if(!Number.isSafeInteger(index)||index<0||index>=EMOJI_SET.length)
    throw Error("Unknown emoji");
  return EMOJI_SET[index];
}
export function composeDraft(current,added) {
  if(typeof current!=="string"||typeof added!=="string"||!added ||
    /[\u0000-\u0008\u000b-\u001f\u007f]/.test(added))
    throw Error("Invalid draft insertion");
  const spacer=current&&!/\s$/u.test(current)?" ":"";
  const next=current+spacer+added;
  if(Array.from(next).length>4096)throw Error("Telegram draft limit exceeded");
  return next;
}
export function normalizeLoadedMessages(input) {
  if(!Array.isArray(input))throw TypeError("Expected loaded message list");
  return input.slice(0,MAX_MESSAGES).filter(row=>row && typeof row==="object" &&
    ((Number.isSafeInteger(row.id) && row.id>0) ||
      (typeof row.id==="string" && /^[1-9][0-9]{0,18}$/u.test(row.id))) &&
    typeof row.text==="string" &&
    row.text.length<=8192 && typeof row.is_outgoing==="boolean").map(row=>({
      id:row.id,
      text:row.text.slice(0,4096),
      is_outgoing:row.is_outgoing,
      date:Number.isSafeInteger(row.date)&&row.date>0?row.date:0
    }));
}
export function filterLoadedMessages(input,{query="",direction="all"}={}) {
  if(typeof query!=="string"||Array.from(query).length>100)
    throw Error("Filter query too long");
  if(!["all","incoming","outgoing"].includes(direction))
    throw Error("Unsupported filter");
  const q=query.toLocaleLowerCase().trim();
  return normalizeLoadedMessages(input)
    .filter(row=> (direction==="all" ||
      row.is_outgoing===(direction==="outgoing")) &&
      (!q||row.text.toLocaleLowerCase().includes(q)))
    .sort((a,b)=>a.date-b.date||String(a.id).localeCompare(String(b.id))).slice(0,100);
}
export function summarizeLoadedMessages(input) {
  const rows=normalizeLoadedMessages(input);
  const outgoing=rows.filter(row=>row.is_outgoing).length;
  return Object.freeze({loaded:rows.length,outgoing,
    incoming:rows.length-outgoing,text:rows.filter(row=>row.text.trim()).length,
    sampleOnly:true});
}
