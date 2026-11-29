import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

function harness() {
  const calls=[];
  const root={
    qrcode:(version,level)=>{
      assert.equal(version,0);
      assert.equal(level,"M");
      return {
        addData:(text,encoding)=>calls.push({text,encoding}),
        make:()=>{},
        getModuleCount:()=>21,
        isDark:(row,col)=>row===col||row===20-col
      };
    }
  };
  const ctx={window:root};
  runInNewContext(readFileSync(new URL("../web/app/qr_login.js",import.meta.url),"utf8"),
    ctx,{filename:"qr_login.js"});
  const canvas={
    width:1,height:1,hidden:true,rects:[],
    getContext(type){
      assert.equal(type,"2d");
      return {set fillStyle(value){this.color=value;},
        fillRect:(x,y,w,h)=>canvas.rects.push([x,y,w,h])};
    }
  };
  return {helper:root.DyrakQrLogin,canvas,calls};
}
test("QR login enforces official tg://login?token=base64url format without token leaks",()=>{
  const {helper}=harness();
  const valid="tg://login?token="+"Ab_9-".repeat(8);
  assert.equal(helper.validLink(valid),true);
  for(const link of [
    "",null,42,"https://telegram.org", "tg://resolve?domain=someone",
    "https://evil.example/qr?token="+"a".repeat(48),
    "tg://login?token=short","tg://login?token="+"a".repeat(769),
    "tg://login?token="+"x".repeat(64)+"&redirect=https://evil.test",
    "tg://login?token="+"x".repeat(64)+"#fragment",
    "tg://login?token="+"x".repeat(64)+"\n",
    "tg://login?token="+"x".repeat(64)+String.fromCharCode(10),
    "tg://login?token="+"x".repeat(64)+String.fromCharCode(13),
    "tg://login?token="+"x".repeat(64)+String.fromCharCode(0),
    "tg://login?token="+"x".repeat(64)+String.fromCharCode(0x2028),
    "tg://login?token="+"x".repeat(30)+"/evil",
    "tg://login?token="+"x".repeat(30)+"?evil=true",
  ])assert.equal(helper.validLink(link),false,JSON.stringify(link));
});
test("QR locally paints scannable matrix with quiet zone, and wipes canvas when done",()=>{
  const {helper,canvas,calls}=harness(),link="tg://login?token="+"a".repeat(64);
  const rendered=helper.render(canvas,link);
  assert.equal(calls.length,1);
  assert.equal(calls[0].text,link);
  assert.equal(calls[0].encoding,"Byte");
  assert.equal(rendered.modules,21);
  assert.equal(canvas.hidden,false);
  assert.ok(canvas.width>21 && canvas.height===canvas.width);
  assert.ok(canvas.rects.length>=22,"white background plus QR dark pixels");
  assert.ok(canvas.rects[1][0]>0 && canvas.rects[1][1]>=0,"quiet border");
  helper.clear(canvas);
  assert.equal(canvas.hidden,true);
  assert.equal(canvas.width,1);
  assert.equal(canvas.height,1);
});
test("invalid QR input never reaches QR encoder or any network or storage API",()=>{
  const {helper,canvas,calls}=harness();
  assert.throws(()=>helper.render(canvas,"https://evil.test"),/Invalid official/);
  assert.equal(calls.length,0);
  const source=readFileSync(new URL("../web/app/qr_login.js",import.meta.url),"utf8");
  for(const forbidden of ["fetch(","XMLHttpRequest","WebSocket(","localStorage",
    "sessionStorage","clipboard","createSvgTag","innerHTML","api.telegram.org",
    "src=","outerHTML","atob("]){
    assert.equal(source.includes(forbidden),false,forbidden);
  }
});
