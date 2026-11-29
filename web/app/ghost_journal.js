// Original MIT implementation. Session journal remains RAM-only.
// Optional capture callbacks receive copies for explicitly unlocked encrypted vaults.
// Never writes Telegram message contents to localStorage, IndexedDB or logs.
(function (root) {
  "use strict";
  function createSessionJournal({now=()=>Date.now(),maxEntries=200,ttlMs=24*60*60*1000,onCapture=null}={}) {
    if (!Number.isSafeInteger(maxEntries) || maxEntries<1 || maxEntries>1000 ||
        !Number.isSafeInteger(ttlMs) || ttlMs<1000 || ttlMs>7*86400000) {
      throw new RangeError("Invalid bounded journal");
    }
    let enabled=false;
    let records=[];
    const prune=()=>{
      const cutoff=now()-ttlMs;
      records=records.filter(r=>r.savedAt>cutoff).slice(-maxEntries);
    };
    const snapshot=(message,chat)=>{
      if (!message || typeof message!=="object" || message.id==null ||
          message.chat_id==null || message.is_secret===true ||
          message.can_be_saved===false || message.ttl>0 ||
          message.self_destruct_time>0 || chat?.has_protected_content===true ||
          chat?.type?.["@type"]==="chatTypeSecret") return null;
      const content=message.content;
      if (content?.["@type"]!=="messageText") return null;
      const value=content.text?.text;
      if (typeof value!=="string" || !value.trim() || Array.from(value).length>4096) return null;
      return {
        chatId:String(message.chat_id), messageId:String(message.id),
        text:value, sentAt:Number(message.date)||0
      };
    };
    const capture=(kind,message,chat)=>{
      if (!enabled || (kind!=="deleted" && kind!=="edited")) return false;
      const data=snapshot(message,chat);
      if (!data) return false;
      prune();
      if (kind==="deleted" && records.some(r=>r.kind===kind &&
          r.chatId===data.chatId && r.messageId===data.messageId)) return false;
      const record={...data,kind,savedAt:now()};
      records.push(record);
      prune();
      if (typeof onCapture==="function") onCapture({...record});
      return true;
    };
    const captureDeleted=(chatId,ids,loaded,chat)=>{
      if (!enabled || !Array.isArray(ids) || !loaded || typeof loaded.get!=="function") return 0;
      let count=0;
      for (const id of ids.slice(0,100)) {
        const message=loaded.get(id) ?? loaded.get(Number(id)) ?? loaded.get(String(id));
        if (message && String(message.chat_id)===String(chatId) &&
            capture("deleted",message,chat)) count++;
      }
      return count;
    };
    return Object.freeze({
      get enabled(){return enabled;},
      setEnabled(value){
        enabled=value===true;
        if (!enabled) records=[];
        else prune();
      },
      captureDeleted,
      captureEdited(message,chat){return capture("edited",message,chat);},
      list(chatId){
        prune();
        return records.filter(r=>String(chatId)===r.chatId).map(r=>({...r})).reverse();
      },
      get size(){prune();return records.length;},
      clear(){records=[];},
      clearChat(chatId){records=records.filter(r=>r.chatId!==String(chatId));}
    });
  }
  root.DyrakGhostJournal=Object.freeze({createSessionJournal});
})(typeof window!=="undefined"?window:globalThis);
