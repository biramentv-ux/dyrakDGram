#!/usr/bin/env node
// Publisher-only local Ed25519 signing. Never upload or commit the private key.
// Usage: node scripts/sign_wasm_plugin.mjs unsigned.json module.wasm private-key.pem signed.json
import {readFileSync,writeFileSync,lstatSync} from 'node:fs';
import {createHash,createPrivateKey,createPublicKey,sign} from 'node:crypto';
import {canonical} from './plugin_security.mjs';

function regular(path,limit) {
  const meta=lstatSync(path);
  if (!meta.isFile() || meta.isSymbolicLink() || meta.size===0 || meta.size>limit) {
    throw new Error('Refusing symlink, empty or oversized signing input');
  }
  return readFileSync(path);
}

try {
  const [,,draftPath,wasmPath,keyPath,outPath]=process.argv;
  if (!draftPath || !wasmPath || !keyPath || !outPath) {
    throw new Error('Usage: node scripts/sign_wasm_plugin.mjs unsigned.json module.wasm private-key.pem signed.json');
  }
  const draft=JSON.parse(regular(draftPath,16384).toString('utf8'));
  const required=['schema_version','package_id','package_version','minimum_host_version',
    'platforms','capabilities','execution_kind','signer_key_id'];
  if (!draft || Array.isArray(draft) || typeof draft!=='object' ||
      Object.keys(draft).length!==required.length ||
      required.some(key=>!Object.hasOwn(draft,key)) ||
      draft.schema_version!==2 || draft.execution_kind!=='wasm_pure' ||
      JSON.stringify(draft.capabilities)!=='["text.transform_local"]') {
    throw new Error('Invalid unsigned WASM manifest; only pure transform is signable');
  }
  const wasm=regular(wasmPath,65536);
  if (!WebAssembly.validate(wasm)) throw new Error('Module is not valid WebAssembly');
  const body={...draft,payload_sha256:createHash('sha256').update(wasm).digest('hex')};
  const privateKey=createPrivateKey(regular(keyPath,16384));
  if (privateKey.asymmetricKeyType!=='ed25519') throw new Error('Ed25519 key required');
  const signature=sign(null,Buffer.from(canonical(body),'utf8'),privateKey).toString('base64');
  writeFileSync(outPath,JSON.stringify({...body,signature_ed25519:signature},null,2)+'\n',
    {flag:'wx',mode:0o600});
  const publicKey=createPublicKey(privateKey).export({type:'spki',format:'der'}).toString('base64');
  process.stdout.write('Signed manifest written. Publisher SPKI public key (for separately reviewed trust policy): '+publicKey+'\n');
} catch (error) {
  process.stderr.write('SIGNING FAILED: '+String(error.message)+'\n');
  process.exitCode=1;
}
