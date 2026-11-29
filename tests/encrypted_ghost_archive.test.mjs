import test from "node:test";
import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

function indexedDbMemory() {
  const records=new Map();
  let initialized=false;
  return {records, api: {
    open() {
      const request={};
      queueMicrotask(()=>{
        const db={
          objectStoreNames:{contains:()=>initialized},
          createObjectStore:()=>{initialized=true;},
          transaction() {
            const tx={};
            const store={
              get(key){return perform(()=>records.get(key));},
              put(value,key){return perform(()=>{records.set(key,value);return key;});},
              delete(key){return perform(()=>records.delete(key));}
            };
            function perform(fn) {
              const operation={};
              queueMicrotask(()=>{
                try {
                  operation.result=fn();
                  operation.onsuccess?.();
                  queueMicrotask(()=>tx.oncomplete?.());
                } catch (error) {operation.error=error;tx.onerror?.();}
              });
              return operation;
            }
            tx.objectStore=()=>store;
            return tx;
          },
          close(){}
        };
        request.result=db;
        if(!initialized) request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    }
  }};
}
function createClient(database,now=()=>Date.now()) {
  const window={crypto:webcrypto,indexedDB:database,btoa,atob};
  const context={window,crypto:webcrypto,TextEncoder,TextDecoder,btoa,atob};
  const src=readFileSync(new URL("../web/app/encrypted_archive.js",import.meta.url),"utf8");
  runInNewContext(src,context,{filename:"encrypted_archive.js"});
  return window.DyrakEncryptedGhostArchive.createEncryptedArchive({now});
}
const record=(text,chatId="100")=>({
  chatId,messageId:"200",kind:"deleted",text,savedAt:Date.now()
});
test("AES-GCM local vault encrypts at rest and unlocks after restart",async()=>{
  const db=indexedDbMemory();
  const vault=createClient(db.api);
  await vault.unlock("12345","correct horse battery");
  await vault.append(record("Личен текст, който не трябва да е във файла"));
  assert.equal(vault.size,1);
  const raw=JSON.stringify(db.records.get("12345"));
  assert.equal(raw.includes("Личен текст"),false);
  // Base64 ciphertext can randomly contain short digits such as "200".
  // Assert that plaintext schema/IDs are not stored as separate metadata.
  assert.deepEqual(Object.keys(db.records.get("12345")).sort(),["data","iv","salt","v"]);
  assert.equal(raw.includes('"messageId"'),false);
  assert.equal(raw.includes('"chatId"'),false);
  assert.equal(raw.includes("\"data\""),true);
  vault.lock();
  assert.equal(vault.list("100").length,0);
  const again=createClient(db.api);
  await assert.rejects(()=>again.unlock("12345","this is wrong passphrase"));
  assert.equal(again.unlocked,false);
  await again.unlock("12345","correct horse battery");
  assert.equal(again.list("100")[0].text,"Личен текст, който не трябва да е във файла");
  await again.clearChat("100");
  again.lock();
  const third=createClient(db.api);
  await third.unlock("12345","correct horse battery");
  assert.equal(third.size,0);
});
test("separate Telegram account cannot read the first account vault",async()=>{
  const db=indexedDbMemory();
  const first=createClient(db.api);
  await first.unlock("100","correct horse battery");
  await first.append(record("account one text"));
  first.lock();
  const second=createClient(db.api);
  await second.unlock("200","correct horse battery");
  assert.equal(second.size,0);
  await second.append(record("account two text","300"));
  second.lock();
  const restored=createClient(db.api);
  await restored.unlock("100","correct horse battery");
  assert.equal(restored.list("100")[0].text,"account one text");
  assert.equal(restored.list("300").length,0);
  await restored.clear();
  assert.equal(restored.size,0);
});
test("invalid passphrase and account fail closed without IndexedDB writes",async()=>{
  const db=indexedDbMemory(),vault=createClient(db.api);
  await assert.rejects(()=>vault.unlock("../other","correct horse battery"));
  await assert.rejects(()=>vault.unlock("100","short"));
  assert.equal(db.records.size,0);
  await assert.rejects(()=>vault.append(record("not authorized")));
  assert.equal(db.records.size,0);
});
