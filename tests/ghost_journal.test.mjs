import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

const context=vm.createContext({});
vm.runInContext(readFileSync(new URL("../web/app/ghost_journal.js",import.meta.url),"utf8"),context);
const make=context.DyrakGhostJournal.createSessionJournal;
const message=(id,text,extra={})=>({
  id,chat_id:200,date:1000,content:{"@type":"messageText",text:{text}},...extra
});
const map=(...items)=>new Map(items.map(x=>[x.id,x]));

test("disabled by default; opt-in required before deletion; no plaintext persistence",()=>{
  let now=100000;
  const journal=make({now:()=>now,maxEntries:3,ttlMs:5000});
  const old=message(11,"private 💜");
  assert.equal(journal.captureDeleted(200,[11],map(old),{}),0);
  assert.equal(journal.size,0);
  journal.setEnabled(true);
  assert.equal(journal.captureDeleted(200,[11],map(old),{}),1);
  assert.equal(journal.captureDeleted(200,[11],map(old),{}),0);
  assert.equal(journal.list(201).length,0);
  assert.equal(journal.list(200)[0].text,"private 💜");
  assert.equal(journal.list(200)[0].kind,"deleted");
  const copy=journal.list(200)[0];copy.text="tampered";
  assert.equal(journal.list(200)[0].text,"private 💜");
  now+=5000;
  assert.equal(journal.size,0,"24h TTL analogue expires without storage");
  journal.captureDeleted(200,[12],map(message(12,"discard")),null);
  journal.setEnabled(false);
  assert.equal(journal.size,0,"disabling must purge immediately");
  journal.setEnabled(true);
  assert.equal(journal.size,0,"re-enabling must not resurrect prior text");
});

test("edits save previous revision, secret/protected/ephemeral/media cannot be retained",()=>{
  const journal=make();
  journal.setEnabled(true);
  assert.equal(journal.captureEdited(message(1,"before"),{}),true);
  assert.equal(journal.list(200)[0].kind,"edited");
  assert.equal(journal.captureEdited(message(1,"newer"),{}),true);
  for(const item of [
    message(2,"secret",{is_secret:true}),message(3,"expiring",{ttl:2}),
    message(4,"timer",{self_destruct_time:123}),message(5,"no",{can_be_saved:false}),
    {...message(6,"photo"),content:{"@type":"messagePhoto",caption:{text:"x"}}},
  ]) {
    assert.equal(journal.captureEdited(item,{}),false);
  }
  assert.equal(journal.captureEdited(message(7,"secret chat"),{type:{"@type":"chatTypeSecret"}}),false);
  assert.equal(journal.captureEdited(message(7,"protected"),{has_protected_content:true}),false);
  assert.equal(journal.list(200).length,2);
  journal.clearChat(200);
  assert.equal(journal.size,0,"chat protection purges all retained revisions for that chat");
  assert.equal(journal.captureEdited(message(8,"new revision"),null),true);
  journal.clear();
  assert.equal(journal.size,0);
  assert.equal(journal.enabled,true,"user can clear while keeping opt-in on");
});

test("only observed messages for chosen chat are recorded; bounded global archive",()=>{
  const journal=make({maxEntries:2});
  journal.setEnabled(true);
  const loaded=map(message(1,"one"),message(2,"two"),message(3,"three"));
  assert.equal(journal.captureDeleted(201,[1,2],loaded,{}),0);
  assert.equal(journal.captureDeleted(200,[1,2,3,99],loaded,{}),3);
  assert.equal(journal.size,2);
  assert.equal(journal.list(200)[0].messageId,"3");
  assert.equal(journal.list(200)[1].messageId,"2");
  assert.equal(journal.list(200).some(x=>x.text==="one"),false);
  assert.equal(journal.captureDeleted(200,[99],loaded,{}),0);
});
