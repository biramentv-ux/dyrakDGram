import test from "node:test";
import assert from "node:assert/strict";
import {File} from "node:buffer";
import {readFileSync} from "node:fs";
import {
  MAX_BROWSER_UPLOAD_BYTES, BROWSER_FILE_ACCEPT,
  buildBrowserMediaMessage, validateBrowserAttachment, validateBrowserMediaRequest
} from "../web/app/browser_media.js";
import {createBrowserRuntime,validateBrowserRequest} from "../web/app/browser_runtime.js";

const samples = Object.freeze([
  ["document", "report.pdf", "application/pdf", "inputMessageDocument", "document"],
  ["photo", "photo.jpg", "image/jpeg", "inputMessagePhoto", "photo"],
  ["video", "clip.mp4", "video/mp4", "inputMessageVideo", "video"],
  ["audio", "song.mp3", "audio/mpeg", "inputMessageAudio", "audio"],
  ["animation", "sticker.gif", "image/gif", "inputMessageAnimation", "animation"]
]);
const file = (name = "report.pdf", type = "application/pdf") =>
  new File([new Uint8Array([0x64,0x79,0x72,0x61,0x6b])],name,{type});
const clone = obj => ({...obj});

test("five media categories pass unmodified File references into the TDWeb inputFileBlob object",()=>{
  for(const [kind,name,mime,tdType,field] of samples) {
    const chosen=file(name,mime);
    const req=buildBrowserMediaMessage(42,kind,chosen);
    assert.equal(req["@type"],"sendMessage");
    assert.equal(req.chat_id,42);
    assert.equal(req.input_message_content["@type"],tdType);
    assert.equal(req.input_message_content[field]["@type"],"inputFileBlob");
    assert.equal(req.input_message_content[field].data,chosen);
    assert.equal(req.input_message_content[field].name,name);
    assert.deepEqual(req.input_message_content.caption,
      {"@type":"formattedText",text:"",entities:[]});
    assert.equal(validateBrowserMediaRequest(req),true);
    assert.equal(validateBrowserRequest(req),true);
    assert.equal(BROWSER_FILE_ACCEPT[kind]!==undefined,true);
  }
});

test("all file categories fail closed on missing file, forged names and invalid chat ids",()=>{
  for(const invalid of [null,undefined,{},new Uint8Array([1]),"filename.mp3"]) {
    assert.throws(()=>validateBrowserAttachment(invalid,"document"),/Невалиден/);
  }
  for(const name of ["", "../secrets.pdf", "C:\\Windows\\test.exe","bad\nname.pdf",".",".."]) {
    assert.throws(()=>validateBrowserAttachment(file(name),"document"),/Невалиден/);
  }
  for(const id of [0,null,0.5,Number.MAX_SAFE_INTEGER+1,"42",NaN]) {
    assert.throws(()=>buildBrowserMediaMessage(id,"document",file()),/разговор/);
  }
  assert.throws(()=>buildBrowserMediaMessage(42,"exe",file()),/Неподдържан/);
  assert.throws(()=>validateBrowserAttachment(new File([], "empty.pdf"),"document"),/Невалиден/);
});

test("20 MiB cap is enforced even for seemingly valid documents",()=>{
  const large=new File([new Uint8Array(MAX_BROWSER_UPLOAD_BYTES+1)],"archive.bin");
  assert.throws(()=>validateBrowserAttachment(large,"document"),/20 MiB/);
});

test("photo/video/audio/GIF are MIME limited and cannot load active HTML/SVG as media",()=>{
  const invalid=[
    ["photo",file("x.svg","image/svg+xml")],
    ["photo",file("x.html","text/html")],
    ["video",file("movie.exe","application/x-msdownload")],
    ["audio",file("track.js","text/javascript")],
    ["animation",file("x.webp","image/webp")]
  ];
  for(const [kind,chosen] of invalid)
    assert.throws(()=>buildBrowserMediaMessage(42,kind,chosen),/Форматът/);
  assert.equal(validateBrowserAttachment(file("archive.svg","image/svg+xml"),"document"),true);
});

test("no paid broadcast, auto-forward, scheduled send or arbitrary TDLib fields enter the browser media bridge",()=>{
  const req=buildBrowserMediaMessage(42,"document",file());
  for(const options of [
    {options:{allow_paid_broadcast:true}},
    {options:{paid_message_star_count:1}},
    {reply_to:{"@type":"inputMessageReplyToMessage",message_id:7}},
    {webhook:"https://bad.example"},
    {business_connection_id:"token"},
    {"@extra":"x".repeat(65)}
  ]) assert.throws(()=>validateBrowserRequest({...req,...options}),/Неразрешени|идентификатор/);
  const c=req.input_message_content;
  for(const modified of [
    {...c,document:{...c.document,name:"different.pdf"}},
    {...c,document:{...c.document,data:"not-a-real-blob"}},
    {...c,document:{...c.document,local_path:"/home/user/secrets"}},
    {...c,paid_media:true},
    {...c,caption:{...c.caption,text:"hidden caption"}},
    {...c,disable_content_type_detection:false},
    {...c,thumbnail:{uri:"https://bad.example"}}
  ]) assert.throws(()=>validateBrowserRequest({...req,input_message_content:modified}),
    /подменено|Невалиден|опасни|истински/);
});

test("a real TDWeb authorization-ready update is required before document send",async()=>{
  class FakeTdClient {
    static last;
    constructor(options){this.options=options;this.sent=[];FakeTdClient.last=this;}
    emit(type){this.options.onUpdate({"@type":"updateAuthorizationState",authorization_state:{"@type":type}});}
    async send(request){this.sent.push(request);return {"@type":"ok"};}
  }
  const runtime=createBrowserRuntime({TdClient:FakeTdClient});
  FakeTdClient.last.emit("authorizationStateWaitTdlibParameters");
  const req=buildBrowserMediaMessage(42,"document",file());
  await assert.rejects(runtime.tauri.invoke("telegram_send",{request:req}),/потвърден/);
  assert.equal(FakeTdClient.last.sent.length,0);
  FakeTdClient.last.emit("authorizationStateReady");
  await runtime.tauri.invoke("telegram_send",{request:req});
  assert.equal(FakeTdClient.last.sent.length,1);
  assert.equal(FakeTdClient.last.sent[0].input_message_content.document.data,
    req.input_message_content.document.data);
  FakeTdClient.last.emit("authorizationStateClosing");
  await assert.rejects(runtime.tauri.invoke("telegram_send",{request:req}),/потвърден/);
  assert.equal(FakeTdClient.last.sent.length,1);
});

test("upload source is isolated from credentials, base64 extraction and external relays",()=>{
  const src=readFileSync(new URL("../web/app/browser_media.js",import.meta.url),"utf8");
  for(const forbidden of ["fetch(","XMLHttpRequest","localStorage","sessionStorage",
    "WebSocket(","FileReader(","readAsDataURL(","application/x-www-form-urlencoded","payments.sendStarsForm"])
    assert.equal(src.includes(forbidden),false,forbidden);
});
