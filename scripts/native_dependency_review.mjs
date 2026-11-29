// Strict six-platform dependency audit receipt verification and provisional inventory.
// An Ed25519 review attests report authorship, not independently proved technical correctness.
import {createHash, createPublicKey, verify} from 'node:crypto';
import {lstatSync, readFileSync, writeFileSync, existsSync} from 'node:fs';
import {canonical} from './plugin_security.mjs';
export const REVIEW_PLATFORMS=Object.freeze(['windows','linux','macos','android','ios','web']);
const SHA40=/^[0-9a-f]{40}$/, SHA64=/^[0-9a-f]{64}$/;
const BASE64=/^[A-Za-z0-9+/]+={0,2}$/;

function hashEvidence(path){
  if(!/^qa\/evidence\/[a-zA-Z0-9_./-]+$/.test(path) ||
     path.split('/').includes('..')) throw Error('Dependency evidence path outside QA');
  const stat=lstatSync(path);
  if(!stat.isFile()||stat.isSymbolicLink()) throw Error('Dependency report is not a regular file');
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

export function verifyDependencyReviewReceipts(collection,trust,commitSha,
    {hashFile=hashEvidence}={}){
  if(!SHA40.test(commitSha) || collection?.schema_version!==1 ||
     !Array.isArray(collection.reviews) || trust?.schema_version!==1 ||
     !Array.isArray(trust.revoked_keys) || !trust.trusted_keys){
    throw Error('Missing independently signed dependency review ledger');
  }
  const passed=new Set();
  for(const receipt of collection.reviews){
    const keys=['schema_version','commit_sha','platform','report_path','report_sha256',
      'reviewer_key_id','reviewed_at','decision','signature_ed25519'];
    if(!receipt || Object.keys(receipt).sort().join('|')!==keys.sort().join('|') ||
       receipt.schema_version!==1 || receipt.commit_sha!==commitSha ||
       !REVIEW_PLATFORMS.includes(receipt.platform) || passed.has(receipt.platform) ||
       receipt.decision!=='approved' || !SHA64.test(receipt.report_sha256||'') ||
       typeof receipt.report_path!=='string' ||
       !/^qa\/evidence\/[a-zA-Z0-9_./-]+$/.test(receipt.report_path) ||
       receipt.report_path.split('/').includes('..') ||
       !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(receipt.reviewed_at||'') ||
       !BASE64.test(receipt.signature_ed25519||'')){
      throw Error('Malformed, duplicate, stale or non-approved dependency receipt');
    }
    if(trust.revoked_keys.includes(receipt.reviewer_key_id)){
      throw Error('Dependency reviewer key was revoked');
    }
    const signer=trust.trusted_keys[receipt.reviewer_key_id];
    if(!signer || signer.status!=='trusted' ||
       signer.role!=='independent_dependency_reviewer' ||
       !BASE64.test(signer.public_key_spki_der_b64||'')){
      throw Error('Trusted independent dependency reviewer not found');
    }
    if(hashFile(receipt.report_path)!==receipt.report_sha256){
      throw Error('Reviewed dependency report hash mismatch');
    }
    const unsigned={...receipt};
    delete unsigned.signature_ed25519;
    let valid=false;
    try{
      const publicKey=createPublicKey({key:Buffer.from(signer.public_key_spki_der_b64,'base64'),
        format:'der',type:'spki'});
      valid=publicKey.asymmetricKeyType==='ed25519' &&
        verify(null,Buffer.from(canonical(unsigned)),publicKey,
          Buffer.from(receipt.signature_ed25519,'base64'));
    }catch{/* invalid signatures must refuse */}
    if(!valid) throw Error('Invalid dependency reviewer Ed25519 signature');
    passed.add(receipt.platform);
  }
  for(const platform of REVIEW_PLATFORMS){
    if(!passed.has(platform)) throw Error('Missing independently reviewed dependencies for '+platform);
  }
  return {platforms:[...passed],signed_reports:passed.size};
}

export function provisionalDependencyReport({tdlib,toolchains,appleScript,sha}){
  if(!SHA40.test(sha) || tdlib?.source?.repository!=='https://github.com/tdlib/td.git' ||
     !SHA40.test(tdlib.source.revision||'') || !SHA40.test(tdlib.source.git_tree||'') ||
     toolchains?.openssl_android?.repository!=='https://github.com/openssl/openssl.git' ||
     !SHA40.test(toolchains.openssl_android.commit||'') ||
     !SHA40.test(toolchains.openssl_android.git_tree||'') ||
     toolchains?.vcpkg_windows?.repository!=='https://github.com/microsoft/vcpkg.git' ||
     !SHA40.test(toolchains.vcpkg_windows.commit||'') ||
     !SHA40.test(toolchains.vcpkg_windows.git_tree||'')){
    throw Error('Source/dependency commit and Git tree pins missing or malformed');
  }
  const external=tdlib.external_dependencies||[];
  const unresolved=external.filter(d=>d.version==='UNRESOLVED'||!SHA64.test(d.sha256||''))
    .map(d=>d.name);
  const blockers=[
    ...unresolved.map(n=>'Unresolved independent version/sha256 for '+n),
    ...(appleScript.includes('Historical upstream example builds OpenSSL 3.1.5') ?
      ['Unsupported historical OpenSSL 3.1.5 in iOS cross-build'] : []),
    'Six signed independent dependency review reports absent',
    'Actual publisher signatures and physical-device Telegram acceptance absent',
    'Linux system dependency/binary SBOM provenance not fully pinned'
  ];
  return {
    schema_version:1,commit_sha:sha,
    kind:'PROVISIONAL-SOURCE-PIN-INVENTORY-NOT-INDEPENDENT-AUDIT',
    source_commit_hash_fields_checked:true,
    installed_binary_dependencies_verified:false,
    independent_security_review_verified:false,
    production_release_approved:false,
    actual_signed_packages_verified:false,
    physical_device_telegram_login_verified:false,
    packages:[
      {name:'TDLib',version:tdlib.source.version,commit:tdlib.source.revision,
        license:tdlib.source.license,security_approved:false},
      {name:'OpenSSL Android',version:toolchains.openssl_android.version,
        commit:toolchains.openssl_android.commit,license:'NOASSERTION',security_approved:false},
      {name:'vcpkg Windows',version:'commit-pinned',commit:toolchains.vcpkg_windows.commit,
        license:'NOASSERTION',security_approved:false},
      ...external.map(d=>({name:d.name,version:d.version,
        commit:null,license:'NOASSERTION',security_approved:false}))
    ],
    blockers
  };
}

if(process.argv[1] && import.meta.url===new URL('file://'+process.argv[1]).href){
  try{
    const args=process.argv.slice(2);
    const value=(key)=>{
      const index=args.indexOf(key);
      if(index<0 || index+1>=args.length || args[index+1].startsWith('--')){
        throw Error('Required argument missing: '+key);
      }
      return args[index+1];
    };
    const sha=value('--commit'),output=value('--output'),strict=args.includes('--strict');
    const load=p=>JSON.parse(readFileSync(p,'utf8'));
    const report=provisionalDependencyReport({
      tdlib:load('mobile/native/tdlib.lock.json'),
      toolchains:load('mobile/native/multiplatform-build.lock.json'),
      appleScript:readFileSync('scripts/build_official_tdlib_apple.sh','utf8'),
      sha
    });
    if(strict){
      const verified=verifyDependencyReviewReceipts(
        load('qa/evidence/dependency_reviews.json'),
        load('qa/evidence/trusted_reviewers.json'),sha);
      // Reviewer approvals cover report integrity and provenance decisions,
      // not Windows/Apple signing or physical-device acceptance (separate gates).
      // Source metadata must be updated and independently reviewed first.
      const unresolved=report.blockers.filter(b=>
        b.startsWith('Unresolved independent version/sha256') ||
        b.startsWith('Unsupported historical OpenSSL'));
      if(verified.signed_reports!==6||unresolved.length){
        throw Error('Independent review cannot clear unresolved/retired source dependencies');
      }
      report.independent_security_review_verified=true;
      report.blockers=report.blockers.filter(b=>!b.startsWith('Six signed independent'));
    }
    if(output.startsWith('qa/evidence/') || existsSync(output)){
      throw Error('Do not overwrite signed QA evidence or existing reports');
    }
    writeFileSync(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
    console.log('PROVISIONAL dependency report:',output,'blockers:',report.blockers.length);
  }catch(error){
    console.error('DEPENDENCY RELEASE BLOCKED:',error.message);
    process.exitCode=1;
  }
}
