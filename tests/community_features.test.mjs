import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const sandbox={window:{}};
runInNewContext(readFileSync(new URL("../web/app/community_features.js",import.meta.url),"utf8"),sandbox);
const features=sandbox.window.DyrakCommunityFeatures;
const vectors=JSON.parse(readFileSync(new URL("../shared/community_features_vectors.json",import.meta.url),"utf8"));

test("pure community privacy features, deterministic JS/Dart contract",()=>{
  assert.equal(vectors.schema_version,1);
  for(const x of vectors.character_cases) assert.equal(features.characterCount(x.text),x.count);
  for(const x of vectors.privacy_cases){
    assert.equal(features.visibleTitle(x.title,x.streamer),x.visible_title);
    assert.equal(features.visibleMessage(x.message,x.streamer),x.visible_message);
  }
  for(const x of vectors.unread_cases) assert.equal(features.visibleChat(x.unread,x.only),x.visible);
});
test("default privacy controls do not change the underlying user data",()=>{
  const message="Тайно 😀";
  assert.equal(features.visibleMessage(message,true),"Съобщението е скрито");
  assert.equal(features.visibleMessage(message,false),message);
  assert.equal(features.characterCount(message),7);
  assert.throws(()=>features.characterCount(null),{name:"TypeError",message:"Text required"});
});
test("streamer UI privacy is not fake Telegram Ghost Mode",()=>{
  const source=readFileSync(new URL("../web/app/community_features.js",import.meta.url),"utf8");
  for(const forbidden of ["telegram_send","__TAURI__","fetch(","sendMessage","viewMessages(","localStorage","XMLHttpRequest"]){
    assert.equal(source.includes(forbidden),false);
  }
});
