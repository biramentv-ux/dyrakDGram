// Browser/Tauri WebView UI for SIGNED pure-WASM extensions. No automatic send.
// Explicit signer trust and per-package grant are session-only, fail closed.
import {SignedWasmPluginHost,verifySignedWasm} from './signed_wasm_extensions.js';
const $=id=>document.getElementById(id);
const host=new SignedWasmPluginHost();
let revision=0, preview=null, pending=false;
const status=(message)=>{$('signed-plugin-status').textContent=String(message).slice(0,360);};
function invalidate(){
  revision++; preview=null;
  $('signed-plugin-preview').value='';
  $('signed-plugin-insert').disabled=true;
}
function reset(){
  host.reset();invalidate();render();
  $('signed-plugin-spki').value='';
  $('signed-plugin-trust').checked=false;
  $('signed-plugin-grant').checked=false;
  status('Сесията е сменена. Всички ключове и разрешения са отнети.');
}
function noteChatSwitch(){
  host.cancelActive('Разговорът се смени.');invalidate();
}
window.DyrakSignedPlugins={reset,noteChatSwitch};
function selected(){
  return host.list().find(x=>x.id===$('signed-plugin-choice').value);
}
function composerReady(){
  const field=$('message');
  return !!field&&!field.disabled&&$('messenger').hidden===false;
}
function render(){
  const entries=host.list(),select=$('signed-plugin-choice');
  const previous=select.value;
  select.replaceChildren();
  for(const x of entries){
    const opt=document.createElement('option');
    opt.value=x.id;
    opt.textContent=(x.granted?'✓ ':'⛔ ')+x.id+' v'+x.version;
    select.append(opt);
  }
  select.disabled=entries.length===0;
  select.value=entries.some(x=>x.id===previous)?previous:(entries[0]?.id||'');
  const entry=selected();
  $('signed-plugin-run').disabled=!entry?.granted||pending;
  $('signed-plugin-revoke').disabled=!entry?.granted||pending;
  $('signed-plugin-remove').disabled=!entry||pending;
  $('signed-plugin-revoke-signer').disabled=!entry||pending;
  $('signed-plugin-install').disabled=pending;
  $('signed-plugin-details').textContent=entry?
    entry.id+' · версия '+entry.version+' · издател '+entry.signer+
    ' · SHA256 '+entry.sha256+' · право '+entry.capability+
    ' · '+(entry.granted?'РАЗРЕШЕНО':'ОТНЕТО')
    :'Няма инсталирани изпълними плъгини в тази сесия.';
}
async function fileContent(input,max,extension){
  const files=input.files;
  if(!files||files.length!==1||!files[0].name.toLowerCase().endsWith(extension)||
      files[0].size<1||files[0].size>max)
    throw Error('Избери един локален '+extension+' файл до '+max+' байта.');
  return files[0].arrayBuffer();
}
async function install(){
  if(pending)return;
  pending=true;render();
  try{
    if(!$('signed-plugin-trust').checked||!$('signed-plugin-grant').checked)
      throw Error('Отбележи отделно доверието към издателя и разрешението за обработка на текст.');
    const [rawManifest,rawWasm]=await Promise.all([
      fileContent($('signed-plugin-manifest'),16384,'.json'),
      fileContent($('signed-plugin-wasm'),65536,'.wasm')
    ]);
    const manifest=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(rawManifest));
    const spki=$('signed-plugin-spki').value.trim();
    const payload=new Uint8Array(rawWasm);
    // Verify content and signature before showing the final trust prompt.
    const info=await verifySignedWasm({manifest,payload,signerSpkiBase64:spki,
      subtle:globalThis.crypto?.subtle});
    const confirmation='Доверяваш се на този публичен Ed25519 ключ САМО за текущата сесия.\n'+
      'Издател: '+info.signer+'\nОтпечатък SHA-256: '+info.fingerprint+'\n\n'+
      'Пакет: '+info.id+' v'+info.version+'\nSHA-256 модул: '+info.sha256+'\n'+
      'Единствено разрешение: text.transform_local\n\n'+
      'Провери отпечатъка чрез независим източник. Подписът сам по себе си не доказва самоличността на издателя.\nПродължи?';
    if(!window.confirm(confirmation))throw Error('Инсталирането е отменено.');
    await host.install({manifest,payload,signerSpkiBase64:spki,trustSigner:true,grant:true});
    $('signed-plugin-spki').value='';
    $('signed-plugin-manifest').value='';
    $('signed-plugin-wasm').value='';
    $('signed-plugin-trust').checked=false;
    $('signed-plugin-grant').checked=false;
    status('Подписът е проверен. Изпълнението е разрешено само за тази версия и тази сесия.');
  }catch(error){status('Отказ: '+String(error.message||error));}
  finally{pending=false;render();}
}
async function execute(){
  const entry=selected();
  if(!entry||!entry.granted)return;
  if(!composerReady()){status('Избери оторизиран Telegram разговор.');return;}
  const field=$('message'), source=field.value;
  if(!source){status('Няма текст в полето за писане.');return;}
  invalidate();
  const stamp=revision;
  pending=true;render();
  try{
    const output=await host.run(entry.id,source);
    if(stamp!==revision||!composerReady()||field.value!==source||
        !host.list().some(x=>x.id===entry.id&&x.granted))
      throw Error('Текстът, разговорът или разрешението са променени. Резултатът е изхвърлен.');
    if([...output].length>4096)throw Error('Резултатът надвишава лимита за съобщение.');
    preview={id:entry.id,source,output,revision:stamp};
    $('signed-plugin-preview').value=output;
    $('signed-plugin-insert').disabled=false;
    status('WASM изпълнението приключи. Прегледай резултата и натисни „Вмъкни“. Нищо не е изпратено.');
  }catch(error){status('Неуспешно WASM изпълнение: '+String(error.message||error));}
  finally{pending=false;render();}
}
function insert(){
  if(!preview||!composerReady()||revision!==preview.revision||
      $('message').value!==preview.source||
      !host.list().some(x=>x.id===preview.id&&x.granted)){
    invalidate();status('Отказано вмъкване: контекстът се е променил.');return;
  }
  $('message').value=preview.output;
  $('message').dispatchEvent(new Event('input',{bubbles:true}));
  $('message').focus();
  invalidate();
  status('Резултатът е вмъкнат само в редактора. За изпращане натисни отделно „Изпрати“.');
}
function revoke(){
  const entry=selected();if(!entry)return;
  host.revokeGrant(entry.id);invalidate();render();
  status('Разрешението за '+entry.id+' е отнето. Работещият Worker е прекратен.');
}
function revokeSigner(){
  const entry=selected();if(!entry)return;
  if(!window.confirm('Да отнема доверие на издателя '+entry.signer+' и всички негови изпълнения?'))return;
  host.revokeSigner(entry.signer);invalidate();render();
  status('Издателят е блокиран за текущата сесия.');
}
function remove(){
  const entry=selected();if(!entry)return;
  host.remove(entry.id);invalidate();render();
  status('Пакетът е премахнат от паметта.');
}
function start(){
  if(!$('signed-wasm-manager'))return;
  $('signed-plugin-install').addEventListener('click',install);
  $('signed-plugin-choice').addEventListener('change',()=>{invalidate();render();});
  $('signed-plugin-run').addEventListener('click',execute);
  $('signed-plugin-insert').addEventListener('click',insert);
  $('signed-plugin-revoke').addEventListener('click',revoke);
  $('signed-plugin-revoke-signer').addEventListener('click',revokeSigner);
  $('signed-plugin-remove').addEventListener('click',remove);
  $('signed-plugin-preview').readOnly=true;
  $('signed-plugin-insert').disabled=true;
  if(typeof Worker==='undefined'||!globalThis.crypto?.subtle){
    $('signed-plugin-install').disabled=true;
    status('Този браузър/WebView не поддържа нужния Worker или WebCrypto. Изпълнението е забранено.');
    return;
  }
  render();
  status('Плъгините не се зареждат автоматично. Импортирай подписан WASM и провери издателя.');
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);
else start();
