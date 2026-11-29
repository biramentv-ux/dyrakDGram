import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash, generateKeyPairSync, sign} from 'node:crypto';
import {SignedWasmRuntime} from '../scripts/signed_wasm_runtime.mjs';
import {canonical, verifyPluginPackage} from '../scripts/plugin_security.mjs';

// A real WASM module with bounded memory and transform(ptr,len) => len.
// It copies input in place. No imports and no Telegram/native bindings.
const IDENTITY = Buffer.from([
  0,97,115,109,1,0,0,0,
  1,7,1,96,2,127,127,1,127,
  3,2,1,0,
  5,4,1,1,1,16,
  7,22,2,6,109,101,109,111,114,121,2,0,
  9,116,114,97,110,115,102,111,114,109,0,0,
  10,6,1,4,0,32,1,11
]);
const LOOP = Buffer.concat([
  IDENTITY.subarray(0, IDENTITY.length - 8),
  Buffer.from([10,11,1,9,0,3,64,12,0,11,65,0,11])
]);

const PLATFORMS = {win32:'windows',darwin:'macos',linux:'linux'};

function fixture(wasm=IDENTITY) {
  const {privateKey,publicKey}=generateKeyPairSync('ed25519');
  const body = {schema_version:2,package_id:'verified-transform',
    package_version:'1.0.0',minimum_host_version:'0.4.0',
    platforms:['windows','macos','linux'],
    capabilities:['text.transform_local'],execution_kind:'wasm_pure',
    payload_sha256:createHash('sha256').update(wasm).digest('hex'),
    signer_key_id:'test-signer'};
  const signature_ed25519=sign(null,Buffer.from(canonical(body)),privateKey).toString('base64');
  const manifest={...body,signature_ed25519};
  const platform=PLATFORMS[process.platform];
  const policy={schema_version:1,allow_executable:true,
    trusted_signers:{'test-signer':{status:'trusted',
      public_key_spki_der_b64:publicKey.export({type:'spki',format:'der'}).toString('base64')}},
    revoked_signers:[],revoked_packages:[],minimum_versions:{}};
  const grants={'verified-transform':{platform,package_version:'1.0.0',
    payload_sha256:body.payload_sha256,user_opt_in:true,
    capabilities:['text.transform_local']}};
  return {manifest,payload:wasm,policy,grants,platform,hostVersion:'0.4.0'};
}

test('a real signed WASM plugin runs in a separate process and returns user-controlled text',async()=>{
  const f=fixture();
  assert.equal(WebAssembly.validate(f.payload),true);
  assert.equal(verifyPluginPackage(f).execution_permitted,true);
  const runner=new SignedWasmRuntime(f);
  assert.deepEqual(runner.install(f),{id:'verified-transform',version:'1.0.0',
    capability:'text.transform_local',execution_permitted:true});
  assert.equal(await runner.run('verified-transform','Реален WASM тест'), 'Реален WASM тест');
});

test('execution is denied without an exact consent grant or after revocation',async()=>{
  const f=fixture();
  const runner=new SignedWasmRuntime(f);
  runner.install(f);
  runner.revokeGrant('verified-transform');
  await assert.rejects(runner.run('verified-transform','test'),/opt-in/);
  runner.setGrants(f.grants);
  assert.equal(await runner.run('verified-transform','test'),'test');
  runner.revokePackage('verified-transform');
  await assert.rejects(runner.run('verified-transform','test'),/revoked/);
});

test('signer revocation applies even after module was installed',async()=>{
  const f=fixture();
  const runner=new SignedWasmRuntime(f);
  runner.install(f);
  runner.revokeSigner('test-signer');
  await assert.rejects(runner.run('verified-transform','hello'),/revoked/);
});

test('updating trust policy kills old grants and fails closed on next run',async()=>{
  const f=fixture();
  const runner=new SignedWasmRuntime(f);
  runner.install(f);
  runner.updateTrustPolicy({...f.policy, trusted_signers:{}});
  await assert.rejects(runner.run('verified-transform','hello'),/trusted/);
});

test('no forged signatures or dangerous capabilities can be installed',()=>{
  const f=fixture();
  const runner=new SignedWasmRuntime(f);
  assert.throws(()=>runner.install({...f, payload:Buffer.from('evil')}),/SHA256/);
  assert.throws(()=>runner.install({...f, manifest:{...f.manifest,capabilities:['telegram.send']}}),
    /Invalid or repeated/);
  assert.throws(()=>runner.install({...f,manifest:{...f.manifest,execution_kind:'native'}}),
    /unreviewed/);
  assert.throws(()=>new SignedWasmRuntime({...f,platform:'ios'}),/platform/);
});

test('rejects out-of-bounds declarations, oversized text and disallowed outputs',async()=>{
  const wasm=Buffer.from(IDENTITY);
  const memoryHeader=wasm.indexOf(Buffer.from([5,4,1,1,1,16]));
  assert.ok(memoryHeader>0);
  wasm[memoryHeader+5]=17; // memory maximum > 16 pages
  assert.equal(WebAssembly.validate(wasm),true);
  const f=fixture(wasm);
  const runner=new SignedWasmRuntime(f);
  runner.install(f);
  await assert.rejects(runner.run('verified-transform','text'),/WASM memory/);
  await assert.rejects(runner.run('verified-transform','a'.repeat(1025)),/Invalid local text/);
});

test('CPU spinning WASM is terminated by timeout, not run on the host event loop',async()=>{
  assert.equal(WebAssembly.validate(LOOP),true);
  const f=fixture(LOOP);
  const runner=new SignedWasmRuntime(f);
  runner.install(f);
  await assert.rejects(runner.run('verified-transform','hello',{timeoutMs:350}),/timed out/);
  // Runner remains alive after the malicious module is killed.
  runner.remove('verified-transform');
  assert.deepEqual(runner.installed(),[]);
});

test('revocation interrupts a currently running WASM process',async()=>{
  const f=fixture(LOOP);
  const runner=new SignedWasmRuntime(f);
  runner.install(f);
  const pending=runner.run('verified-transform','hello',{timeoutMs:2000});
  setTimeout(()=>runner.revokePackage('verified-transform'),80);
  await assert.rejects(pending,/Package revoked/);
});
