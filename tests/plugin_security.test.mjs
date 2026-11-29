import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync, sign, createHash} from 'node:crypto';
import {canonical, verifyPluginPackage} from '../scripts/plugin_security.mjs';

function fixture() {
  const {privateKey, publicKey} = generateKeyPairSync('ed25519');
  const payload = Buffer.from('{"schema_version":1,"id":"safe-template"}');
  const hash = createHash('sha256').update(payload).digest('hex');
  const manifest = {schema_version:2, package_id:'test-template',
    package_version:'1.2.3', minimum_host_version:'0.4.0',
    platforms:['linux','windows','macos','android','ios'],
    capabilities:['composer.insert_manually'], execution_kind:'data_only',
    payload_sha256:hash, signer_key_id:'publisher-one'};
  const signature = sign(null, Buffer.from(canonical(manifest)), privateKey).toString('base64');
  const policy = {schema_version:1, allow_executable:false,
    trusted_signers:{'publisher-one':{
      status:'trusted',public_key_spki_der_b64:publicKey.export({type:'spki',format:'der'}).toString('base64')
    }}, revoked_signers:[],revoked_packages:[],minimum_versions:{}};
  const grants = {'test-template':{platform:'android',package_version:'1.2.3',
    payload_sha256:hash,user_opt_in:true,capabilities:['composer.insert_manually']}};
  return {manifest:{...manifest,signature_ed25519:signature},payload,policy,grants,
    platform:'android',hostVersion:'0.4.0'};
}
function reject(change, message) {
  const f=fixture();
  change(f);
  assert.throws(() => verifyPluginPackage(f),message);
}

test('valid signature and exact opted-in permissions pass audit, but NOT execution',()=>{
  const verified=verifyPluginPackage(fixture());
  assert.equal(verified.execution_permitted, false);
  assert.deepEqual(verified.capabilities,['composer.insert_manually']);
});
test('tampered payload or metadata fails',()=>{
  reject(f=>{f.payload=Buffer.from('malicious')},/SHA256/);
  reject(f=>{f.manifest.package_version='1.2.4'},/opt-in|signature/);
});
test('unknown signer, revocation and version floors fail',()=>{
  reject(f=>{f.policy.revoked_signers=['publisher-one']},/revoked/);
  reject(f=>{f.policy.revoked_packages=['test-template']},/revoked/);
  reject(f=>{f.policy.minimum_versions['test-template']='1.2.4'},/revoked/);
  reject(f=>{f.policy.trusted_signers={}},/trusted/);
});
test('explicit opt-in and platform scope cannot be inferred',()=>{
  reject(f=>{f.grants={}},/opt-in/);
  reject(f=>{f.grants['test-template'].user_opt_in=false},/opt-in/);
  reject(f=>{f.platform='ios'},/opt-in/);
  reject(f=>{f.grants['test-template'].capabilities=[]},/opt-in/);
});
test('arbitrary capabilities, executable code and schema extensions fail',()=>{
  reject(f=>{f.manifest.capabilities=['telegram.send']},/Invalid or repeated/);
  reject(f=>{f.manifest.execution_kind='wasm'},/Executable/);
  reject(f=>{f.manifest.script='evil()'},/schema/);
  reject(f=>{f.policy.allow_executable=true},/unsafe/);
});
test('no replay or downgrade on updates',()=>{
  const f=fixture(); f.installedVersion='1.2.3';
  assert.throws(()=>verifyPluginPackage(f),/Replay/);
  f.installedVersion='1.2.4';
  assert.throws(()=>verifyPluginPackage(f),/Replay/);
});
test('host version and bad key fail closed',()=>{
  reject(f=>{f.hostVersion='0.3.9'},/Host/);
  reject(f=>{f.policy.trusted_signers['publisher-one'].public_key_spki_der_b64='garbage'},/public key/);
});
