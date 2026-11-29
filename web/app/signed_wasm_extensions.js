// Signed, consent-gated, zero-import WASM text transforms for the browser/Tauri WebView.
// All packages and grants are session-only. No Telegram / TDWeb APIs enter the Worker.
const ALLOWED_KEYS = ['schema_version','package_id','package_version',
  'minimum_host_version','platforms','capabilities','execution_kind',
  'payload_sha256','signer_key_id','signature_ed25519'];
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHA = /^[0-9a-f]{64}$/;
const CAPABILITY = 'text.transform_local';
const MAX_WASM = 65536, MAX_INPUT = 1024, MAX_OUTPUT = 4096, MAX_PAGES = 16;
const decoder = new TextDecoder('utf-8',{fatal:true});
const encoder = new TextEncoder();

function fail(message) { throw Error(message); }
function exactObject(obj,keys) {
  if (!obj || typeof obj!=='object' || Array.isArray(obj) ||
      Object.keys(obj).length!==keys.length ||
      Object.keys(obj).some(k=>!keys.includes(k)) ||
      keys.some(k=>!Object.hasOwn(obj,k))) fail('Невалидна или разширена схема на подписания пакет.');
}
function id(value) {
  return typeof value==='string' && value.length>=3 &&
    value.length<=64 && ID.test(value);
}
function version(value) {
  if(typeof value!=='string'||!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value)) fail('Невалидна версия.');
  const parts=value.split('.').map(Number);
  if(parts.some(x=>!Number.isSafeInteger(x))) fail('Прекалено голяма версия.');
  return parts;
}
function versionAtLeast(actual,minimum) {
  const a=version(actual), b=version(minimum);
  for(let i=0;i<3;i++) if(a[i]!==b[i]) return a[i]>b[i];
  return true;
}
export function canonical(value) {
  if (Array.isArray(value)) return '['+value.map(canonical).join(',')+']';
  if (value && typeof value==='object') {
    return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
  }
  if (value===null||typeof value==='boolean'||typeof value==='string'||
      (typeof value==='number'&&Number.isFinite(value))) return JSON.stringify(value);
  return fail('Подписът съдържа недопустима JSON стойност.');
}
function bytesFromBase64(value) {
  if(typeof value!=='string'||value.length>4096||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) fail('Невалиден base64 ключ или подпис.');
  try{
    const raw=atob(value);
    const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
    if(btoa(String.fromCharCode(...bytes))!==value) fail('Неканоничен base64.');
    return bytes;
  }catch {return fail('Невалиден base64.');}
}
function hex(bytes) {return [...bytes].map(x=>x.toString(16).padStart(2,'0')).join('');}
function readUleb(bytes,loc,end) {
  let n=0,shift=0;
  for(let i=0;i<5;i++){
    if(loc.p>=end) fail('Повредена WASM секция.');
    const part=bytes[loc.p++];
    if(i===4 && (part&0xf0)) fail('WASM integer overflow.');
    n+=(part&127)*2**shift;
    if(!(part&128)){
      if(i && part===0) fail('Неканоничен WASM integer.');
      return n;
    }
    shift+=7;
  }
  return fail('Прекалено голям WASM integer.');
}
export function validateWasmBinary(payload) {
  const b=payload instanceof Uint8Array ? payload : new Uint8Array(payload);
  if(b.byteLength<8||b.byteLength>MAX_WASM ||
      hex(b.subarray(0,8))!=='0061736d01000000') fail('Невалиден WASM v1 или размер над 64 KiB.');
  const loc={p:8}; let memory=false;
  while(loc.p<b.length){
    const kind=b[loc.p++];
    const size=readUleb(b,loc,b.length);
    const end=loc.p+size;
    if(end>b.length) fail('Повредена WASM секция.');
    if(kind===2) fail('WASM импорти са забранени (включително WASI и мрежа).');
    if(kind===5){
      if(memory) fail('Повтаряща се WASM памет.');
      memory=true;
      if(readUleb(b,loc,end)!==1 || readUleb(b,loc,end)!==1)
        fail('Изисква се една несдeлена WASM32 памет с максимум.');
      const min=readUleb(b,loc,end), max=readUleb(b,loc,end);
      if(min<1||max<min||max>MAX_PAGES||loc.p!==end)
        fail('WASM паметта трябва да е до 16 страници.');
    }
    loc.p=end;
  }
  if(!memory) fail('WASM памет без фиксирана горна граница.');
  return true;
}
export async function verifySignedWasm({manifest,payload,signerSpkiBase64,
  subtle,hostVersion='0.4.0',platform='web'}) {
  if(!subtle || typeof subtle.importKey!=='function') fail('Няма поддръжка на Ed25519 WebCrypto.');
  exactObject(manifest,ALLOWED_KEYS);
  if(manifest.schema_version!==2||manifest.execution_kind!=='wasm_pure'||
      !id(manifest.package_id)||!id(manifest.signer_key_id) ||
      !versionAtLeast(hostVersion,manifest.minimum_host_version) ||
      !versionAtLeast(manifest.package_version,'0.0.0') ||
      !Array.isArray(manifest.platforms)||!manifest.platforms.includes(platform)||
      manifest.platforms.length>6 || new Set(manifest.platforms).size!==manifest.platforms.length ||
      manifest.platforms.some(v=>!['windows','macos','linux','android','ios','web'].includes(v))||
      !Array.isArray(manifest.capabilities)||manifest.capabilities.length!==1||
      manifest.capabilities[0]!==CAPABILITY)
    fail('Несъвместим WASM пакет или недопустими разрешения.');
  const bin=payload instanceof Uint8Array ? new Uint8Array(payload) : new Uint8Array(payload);
  validateWasmBinary(bin);
  if(!SHA.test(manifest.payload_sha256)) fail('Невалиден SHA-256.');
  const digest=hex(new Uint8Array(await subtle.digest('SHA-256',bin)));
  if(digest!==manifest.payload_sha256) fail('WASM съдържанието е променено след подписването.');
  const signature=bytesFromBase64(manifest.signature_ed25519);
  if(signature.length!==64) fail('Невалиден Ed25519 подпис.');
  const keyBytes=bytesFromBase64(signerSpkiBase64);
  if(keyBytes.length<40||keyBytes.length>512) fail('Невалиден публичен SPKI ключ.');
  let key;
  try {key=await subtle.importKey('spki',keyBytes,{name:'Ed25519'},false,['verify']);}
  catch {return fail('Неподдържан или невалиден Ed25519 SPKI ключ.');}
  const body={...manifest}; delete body.signature_ed25519;
  if(!await subtle.verify({name:'Ed25519'},key,signature,encoder.encode(canonical(body))))
    fail('Невалиден подпис: пакетът не е подписан с избрания ключ.');
  const fingerprint=hex(new Uint8Array(await subtle.digest('SHA-256',keyBytes)));
  return {id:manifest.package_id, version:manifest.package_version,
    signer:manifest.signer_key_id, fingerprint, capability:CAPABILITY,
    sha256:digest, platform};
}

export class SignedWasmPluginHost {
  #subtle; #workerFactory; #hostVersion; #trusted=new Map();
  #installed=new Map(); #active=new Map(); #epoch=0; #verifying=false;
  constructor({subtle=globalThis.crypto?.subtle,workerFactory=()=>new Worker(
    new URL('./signed_wasm_worker.js',import.meta.url),{type:'module'}),
    hostVersion='0.4.0'}={}) {
    this.#subtle=subtle;
    this.#workerFactory=workerFactory;
    this.#hostVersion=hostVersion;
  }
  list(){
    return [...this.#installed.values()].map(x=>({
      ...x.info, granted:x.granted, trusted:this.#trusted.has(x.info.signer)
    }));
  }
  async install({manifest,payload,signerSpkiBase64,trustSigner=false,grant=false}){
    if(trustSigner!==true||grant!==true) fail('Нужно е изрично съгласие за издателя И разрешението.');
    const epoch=this.#epoch;
    const info=await verifySignedWasm({manifest,payload,signerSpkiBase64,
      subtle:this.#subtle,hostVersion:this.#hostVersion});
    if(epoch!==this.#epoch) fail('Сесията се смени по време на проверката.');
    if(this.#installed.size>=8) fail('Максимум 8 подписани WASM пакета в сесия.');
    if(this.#installed.has(info.id)) fail('Пакетът вече е инсталиран. Отнеми достъп и го премахни.');
    const known=this.#trusted.get(info.signer);
    if(known && known.fingerprint!==info.fingerprint) fail('Издателският ключ е сменен без отнемане на доверие.');
    if(!known) this.#trusted.set(info.signer,{fingerprint:info.fingerprint,spki:signerSpkiBase64});
    const data=payload instanceof Uint8Array?new Uint8Array(payload):new Uint8Array(payload);
    this.#installed.set(info.id,{info,manifest:structuredClone(manifest),
      payload:data,granted:true});
    return {...info,granted:true};
  }
  revokeGrant(packageId){
    this.#epoch++;
    const pkg=this.#installed.get(packageId);
    if(!pkg) return;
    pkg.granted=false; this.#stop(packageId,'Разрешението е отнето.');
  }
  revokeSigner(signerId){
    this.#epoch++;
    this.#trusted.delete(signerId);
    for(const [id,pkg] of this.#installed) {
      if(pkg.info.signer===signerId){
        pkg.granted=false; this.#stop(id,'Доверието към издателя е отнето.');
      }
    }
  }
  remove(packageId){
    this.#epoch++;
    this.#stop(packageId,'Плъгинът е премахнат.');
    this.#installed.delete(packageId);
  }
  cancelActive(reason='Изпълнението е прекратено.'){
    this.#epoch++;
    for(const id of [...this.#active.keys()]) this.#stop(id,reason);
  }
  reset(){
    this.cancelActive('Telegram сесията приключи.');
    this.#installed.clear();
    this.#trusted.clear();
  }
  #stop(id,reason){ this.#active.get(id)?.abort(reason); }
  async run(packageId,text,{timeoutMs=1500}={}){
    const pkg=this.#installed.get(packageId);
    if(!pkg||!pkg.granted) fail('Плъгинът няма действащо разрешение.');
    if(typeof text!=='string'||!text.length||encoder.encode(text).byteLength>MAX_INPUT||
        !Number.isInteger(timeoutMs)||timeoutMs<100||timeoutMs>5000)
      fail('Подай 1..1024 байта UTF-8 текст и допустим срок.');
    if(this.#active.size||this.#verifying) fail('Вече има активно WASM изпълнение.');
    this.#verifying=true;
    const epoch=this.#epoch;
    try {
      const trusted=this.#trusted.get(pkg.info.signer);
      if(!trusted||trusted.fingerprint!==pkg.info.fingerprint)
        fail('Доверието към издателя е отнето.');
      // All integrity, signature, version and scope checks are repeated on every run.
      await verifySignedWasm({manifest:pkg.manifest,payload:pkg.payload,
        signerSpkiBase64:trusted.spki,subtle:this.#subtle,hostVersion:this.#hostVersion});
      if(epoch!==this.#epoch||this.#installed.get(packageId)!==pkg||
          !pkg.granted||!this.#trusted.has(pkg.info.signer))
        fail('Разрешението е отнето по време на проверката.');
    } finally { this.#verifying=false; }
    return new Promise((resolve,reject)=>{
      let worker;
      try {worker=this.#workerFactory();}
      catch(err){reject(err);return;}
      let done=false;
      let timer;
      const finish=(error,result)=>{
        if(done)return;
        done=true; clearTimeout(timer); worker.terminate();
        this.#active.delete(packageId);
        if(error)reject(error);else resolve(result);
      };
      const active={abort:reason=>finish(Error(reason))};
      this.#active.set(packageId,active);
      timer=setTimeout(()=>finish(Error('WASM времевият лимит изтече.')),timeoutMs);
      worker.onerror=()=>finish(Error('WASM Worker се прекрати с грешка.'));
      worker.onmessage=event=>{
        const data=event.data;
        if(!data||typeof data!=='object')return finish(Error('Невалиден отговор от Worker.'));
        if(data.ok!==true) return finish(Error(String(data.error||'WASM е отказан.').slice(0,200)));
        if(typeof data.text!=='string'||encoder.encode(data.text).byteLength>MAX_OUTPUT)
          return finish(Error('Невалиден или прекалено голям резултат.'));
        finish(null,data.text);
      };
      try {worker.postMessage({wasm:pkg.payload.slice().buffer,text});}
      catch(err){finish(err);}
    });
  }
}
