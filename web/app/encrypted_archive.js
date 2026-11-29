// MIT. Opt-in encrypted, per-Telegram-user vault. No plaintext persistent storage.
// WebCrypto AES-256-GCM, PBKDF2-SHA256, random salt/nonce, IndexedDB ciphertext.
// This protects data at rest only: an unlocked compromised client can read it.
(function (root) {
  "use strict";
  const DB = "dyrakdgram-ghost-vault-v1";
  const STORE = "vaults";
  const ITERATIONS = 310000;
  const MAX = 500;
  const AGE = 30 * 86400000;
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const validAccount = id => /^[1-9][0-9]{0,18}$/.test(String(id));
  const bytes = value => Uint8Array.from(value);
  const toBase64 = value => {
    let binary = "";
    for (const v of value) binary += String.fromCharCode(v);
    return btoa(binary);
  };
  const fromBase64 = value => bytes(atob(value).split("").map(c=>c.charCodeAt(0)));
  function database() {
    if (!root.indexedDB) return Promise.reject(new Error("IndexedDB unavailable"));
    return new Promise((resolve,reject)=>{
      const req = root.indexedDB.open(DB,1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
      req.onerror = () => reject(new Error("Vault database unavailable"));
      req.onsuccess = () => resolve(req.result);
    });
  }
  async function storage(account, value, remove=false) {
    const db = await database();
    return new Promise((resolve,reject)=>{
      const tx = db.transaction(STORE, value===undefined && !remove ? "readonly" : "readwrite");
      const store = tx.objectStore(STORE);
      const request = remove ? store.delete(account) : value === undefined ? store.get(account) : store.put(value,account);
      let output;
      request.onsuccess = () => { output = request.result; };
      tx.oncomplete = () => { db.close(); resolve(output); };
      tx.onerror = () => { db.close(); reject(new Error("Vault storage failed")); };
      tx.onabort = () => { db.close(); reject(new Error("Vault storage aborted")); };
    });
  }
  async function derive(password,salt) {
    const material = await root.crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveKey"]);
    return root.crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:ITERATIONS,hash:"SHA-256"},
      material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  }
  function validRecord(r) {
    return r && (r.kind==="deleted"||r.kind==="edited") &&
      typeof r.text==="string" && [...r.text].length<=4096 &&
      /^-?[0-9]{1,20}$/.test(String(r.chatId)) &&
      /^-?[0-9]{1,20}$/.test(String(r.messageId)) &&
      Number.isSafeInteger(r.savedAt) && r.savedAt>0;
  }
  function createEncryptedArchive({now=()=>Date.now()}={}) {
    let account=null, key=null, salt=null, records=[], generation=0;
    let work=Promise.resolve();
    const prune = list => list.filter(r=>validRecord(r)&&r.savedAt>now()-AGE).slice(-MAX);
    async function seal(items) {
      const iv=root.crypto.getRandomValues(new Uint8Array(12));
      const aad=enc.encode("dyrakdgram:vault:1:"+account);
      const ciphertext=await root.crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad},
        key,enc.encode(JSON.stringify({v:1,records:items})));
      return {v:1,salt:toBase64(salt),iv:toBase64(iv),data:toBase64(new Uint8Array(ciphertext))};
    }
    const persist=async()=>storage(account,await seal(records));
    function enqueue(action) {
      const epoch=generation;
      const pending=work.catch(()=>{}).then(async()=>{
        if (!key || epoch!==generation) throw new Error("Vault locked");
        return action();
      });
      work=pending.catch(()=>{});
      return pending;
    }
    return Object.freeze({
      get unlocked(){return key!==null;},
      get size(){return key ? records.length:0;},
      async unlock(accountId,password) {
        if (!validAccount(accountId) || typeof password!=="string" || password.length<12 ||
            password.length>1024 || !root.crypto?.subtle || !root.crypto?.getRandomValues) {
          throw new Error("Secure context, account and passphrase required");
        }
        if (key) throw new Error("Lock the current vault first");
        const id=String(accountId);
        const existing=await storage(id);
        const sourceSalt=existing ? fromBase64(existing.salt) : root.crypto.getRandomValues(new Uint8Array(16));
        if (sourceSalt.length!==16 || (existing && (existing.v!==1||fromBase64(existing.iv).length!==12))) {
          throw new Error("Invalid vault format");
        }
        const nextKey=await derive(password,sourceSalt);
        let nextRecords=[];
        if(existing){
          const plaintext=await root.crypto.subtle.decrypt({
            name:"AES-GCM",iv:fromBase64(existing.iv),
            additionalData:enc.encode("dyrakdgram:vault:1:"+id)
          },nextKey,fromBase64(existing.data));
          const payload=JSON.parse(dec.decode(plaintext));
          if(payload?.v!==1 || !Array.isArray(payload.records) || payload.records.length>MAX)
            throw new Error("Invalid encrypted vault payload");
          nextRecords=prune(payload.records);
        }
        generation++;account=id;key=nextKey;salt=sourceSalt;records=nextRecords;
        if(!existing) await enqueue(persist);
        else if(nextRecords.length!==JSON.parse(dec.decode(await root.crypto.subtle.decrypt({
          name:"AES-GCM",iv:fromBase64(existing.iv),
          additionalData:enc.encode("dyrakdgram:vault:1:"+id)
        },nextKey,fromBase64(existing.data)))).records.length) await enqueue(persist);
        return records.length;
      },
      lock(){ generation++;key=null;account=null;salt=null;records=[]; },
      list(chatId){
        return key?records.filter(r=>r.chatId===String(chatId)).map(r=>({...r})).reverse():[];
      },
      append(entry){
        return enqueue(async()=>{
          if(!validRecord(entry)) return false;
          const r={chatId:String(entry.chatId),messageId:String(entry.messageId),
            kind:entry.kind,text:entry.text,savedAt:entry.savedAt};
          if(r.kind==="deleted" && records.some(x=>x.kind==="deleted"&&x.chatId===r.chatId&&x.messageId===r.messageId)) return false;
          records=prune([...records,r]);
          await persist();
          return true;
        });
      },
      clearChat(chatId){
        return enqueue(async()=>{
          records=records.filter(r=>r.chatId!==String(chatId));
          await persist();
        });
      },
      clear(){
        return enqueue(async()=>{records=[];await persist();});
      },
      destroy(){
        return enqueue(async()=>{await storage(account,null,true);generation++;key=null;account=null;salt=null;records=[];});
      }
    });
  }
  root.DyrakEncryptedGhostArchive=Object.freeze({createEncryptedArchive});
})(typeof window!=="undefined"?window:globalThis);
