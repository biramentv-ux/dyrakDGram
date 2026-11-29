import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign,webcrypto} from 'node:crypto';
import {canonical as nodeCanonical} from '../scripts/plugin_security.mjs';
import {canonical,validateWasmBinary,verifySignedWasm,
  SignedWasmPluginHost} from '../web/app/signed_wasm_extensions.js';

const WASM=Uint8Array.from([
  0,97,115,109,1,0,0,0,
  1,7,1,96,2,127,127,1,127,
  3,2,1,0,
  5,4,1,1,1,16,
  7,22,2,6,109,101,109,111,114,121,2,0,
  9,116,114,97,110,115,102,111,114,109,0,0,
  10,6,1,4,0,32,1,11
]);

function fixture(){
  const {privateKey,publicKey}=generateKeyPairSync('ed25519');
  const spki=publicKey.export({type:'spki',format:'der'}).toString('base64');
  const body={
    schema_version:2,package_id:'browser-test',
    package_version:'1.0.0',minimum_host_version:'0.4.0',
    platforms:['web','windows','macos','linux'],
    capabilities:['text.transform_local'],execution_kind:'wasm_pure',
    payload_sha256:createHash('sha256').update(WASM).digest('hex'),
    signer_key_id:'test-signer'
  };
  const signature_ed25519=sign(null,Buffer.from(nodeCanonical(body)),privateKey).toString('base64');
  return {manifest:{...body,signature_ed25519},
    payload:new Uint8Array(WASM),signerSpkiBase64:spki};
}
class EchoWorker{
  static workers=[];
  terminated=false;
  constructor(){EchoWorker.workers.push(this);}
  postMessage({text}){queueMicrotask(()=>{if(!this.terminated)this.onmessage?.({data:{ok:true,text}});});}
  terminate(){this.terminated=true;}
}
class FrozenWorker{
  static workers=[];
  terminated=false;
  constructor(){FrozenWorker.workers.push(this);}
  postMessage(){}
  terminate(){this.terminated=true;}
}
const host=workerFactory=>new SignedWasmPluginHost({subtle:webcrypto.subtle,workerFactory});
const install=(runner,f)=>runner.install({...f,trustSigner:true,grant:true});

test('Ed25519 canonical cross-runtime signing and real WASM payload verification',async()=>{
  const f=fixture();
  assert.equal(WebAssembly.validate(f.payload),true);
  assert.equal(validateWasmBinary(f.payload),true);
  const {signature_ed25519,...body}=f.manifest;
  assert.equal(canonical(body),nodeCanonical(body));
  const outcome=await verifySignedWasm({...f,subtle:webcrypto.subtle});
  assert.equal(outcome.id,'browser-test');
  assert.equal(outcome.capability,'text.transform_local');
  assert.match(outcome.fingerprint,/^[a-f0-9]{64}$/);
});

test('tampered payload, signature, scope, capabilities and unbounded memory fail closed',async()=>{
  const f=fixture();
  await assert.rejects(verifySignedWasm({...f,payload:Uint8Array.of(1,2),subtle:webcrypto.subtle}),/WASM/);
  await assert.rejects(verifySignedWasm({...f,manifest:{...f.manifest,package_version:'1.0.1'},
    subtle:webcrypto.subtle}),/подпис/);
  await assert.rejects(verifySignedWasm({...f,manifest:{...f.manifest,platforms:['windows']},
    subtle:webcrypto.subtle}),/Несъвместим/);
  await assert.rejects(verifySignedWasm({...f,manifest:{...f.manifest,capabilities:['telegram.send']},
    subtle:webcrypto.subtle}),/Несъвместим/);
  await assert.rejects(verifySignedWasm({...f,manifest:{...f.manifest,script:'bad'},
    subtle:webcrypto.subtle}),/схема/);
  const tooBig=new Uint8Array(WASM);
  const mem=Buffer.from(tooBig).indexOf(Buffer.from([5,4,1,1,1,16]));
  tooBig[mem+5]=17;
  assert.throws(()=>validateWasmBinary(tooBig),/паметта/);
});

test('publisher and capability consent are independent and the grant is session-only',async()=>{
  const f=fixture(),runner=host(()=>new EchoWorker());
  await assert.rejects(runner.install({...f,trustSigner:false,grant:true}),/изрично/);
  await assert.rejects(runner.install({...f,trustSigner:true,grant:false}),/изрично/);
  await install(runner,f);
  assert.equal(await runner.run('browser-test','Здрасти'),'Здрасти');
  runner.revokeGrant('browser-test');
  await assert.rejects(runner.run('browser-test','test'),/разрешение/);
  runner.reset();
  assert.equal(runner.list().length,0);
  await assert.rejects(runner.run('browser-test','test'),/разрешение/);
});

test('publisher revocation immediately denies every package from that signer',async()=>{
  const f=fixture(),runner=host(()=>new EchoWorker());
  await install(runner,f);
  runner.revokeSigner('test-signer');
  assert.equal(runner.list()[0].granted,false);
  await assert.rejects(runner.run('browser-test','Hi'),/разрешение/);
});

test('nonterminating Worker is killed by time limit or session revocation',async()=>{
  const f=fixture(),runner=host(()=>new FrozenWorker());
  await install(runner,f);
  await assert.rejects(runner.run('browser-test','hello',{timeoutMs:100}),/лимит/);
  assert.equal(FrozenWorker.workers.at(-1).terminated,true);
  const running=runner.run('browser-test','again',{timeoutMs:2000});
  await new Promise(resolve=>setTimeout(resolve,30));
  runner.cancelActive('Разговорът е сменен.');
  await assert.rejects(running,/Разговорът/);
  assert.equal(FrozenWorker.workers.at(-1).terminated,true);
  assert.equal(runner.list()[0].granted,true);
});

test('simultaneous runs cannot bypass revocation tracking',async()=>{
  const f=fixture(),runner=host(()=>new FrozenWorker());
  await install(runner,f);
  const p=runner.run('browser-test','first',{timeoutMs:1000});
  await assert.rejects(runner.run('browser-test','second'),/активно/);
  runner.revokeGrant('browser-test');
  await assert.rejects(p,/отнето/);
});
