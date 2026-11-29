// Release readiness: exact-commit CI checks + cryptographically signed physical QA.
// A green mock test cannot produce a physical test receipt.
import {createHash, createPublicKey, verify} from 'node:crypto';
import {readFileSync, lstatSync} from 'node:fs';
import {canonical} from './plugin_security.mjs';
import {verifyDependencyReviewReceipts} from './native_dependency_review.mjs';

export const CI_REQUIRED = [
  'Telegram Desktop checks',
  'iOS and Android mobile source checks',
  'CodeQL Advanced',
  'Telegram Browser TDWeb checks',
];
// Production cannot be authorized from mock/source checks alone. These
// independently executed workflows compile the actual official TDLib C ABI
// for five native clients and scan known third-party advisories. Browser
// TDWeb/WASM is already included in CI_REQUIRED.
export const PRODUCTION_CI_REQUIRED = [
  'Official native TDLib Windows and Android builds (developer only)',
  'Pinned official TDLib Linux native ABI + executable preview',
  'Official pinned TDLib Apple ABI and native developer previews',
  'Dependency vulnerabilities and license change screening (not independent audit)',
];
export const DEVICE_TESTS = [
  'import', 'persistence', 'wrong_schema', 'symlink_storage',
  'profile_switch', 'no_auto_send', 'telegram_login', 'two_account_e2e'
];
const SHA40=/^[a-f0-9]{40}$/;
const SHA64=/^[a-f0-9]{64}$/;
const REQUIRED_PLATFORMS=['android','ios'];
const RELEASE_PLATFORMS=['windows','macos','linux','android','ios'];

export function verifyCiRuns(runs, commitSha) {
  if (!SHA40.test(commitSha)) throw Error('Commit must be exact 40-character Git SHA');
  if (!runs || !Array.isArray(runs.workflow_runs)) throw Error('GitHub runs snapshot missing');
  const found={};
  for(const name of CI_REQUIRED){
    const candidates=runs.workflow_runs
      .filter(r=>r.name===name && r.head_sha===commitSha &&
        r.head_branch==='main' && r.event==='push')
      .sort((a,b)=>(b.id||0)-(a.id||0));
    if (!candidates.length) throw Error(`Missing ${name} on exact main commit ${commitSha}`);
    const run=candidates[0];
    if(run.status!=='completed' || run.conclusion!=='success'){
      throw Error(`Workflow not green on exact commit: ${name} (${run.status}/${run.conclusion})`);
    }
    found[name]={id:run.id,sha:run.head_sha,conclusion:run.conclusion};
  }
  return found;
}

// The same exact main SHA must have FULL successful real-platform workflows.
// PR-only success, stale runs, partial matrices, failed or pending retries
// cannot be promoted. Independent signatures/physical QA are separate gates.
export function verifyProductionCiRuns(runs, commitSha){
  const baseline=verifyCiRuns(runs,commitSha);
  const proven={...baseline};
  for(const name of PRODUCTION_CI_REQUIRED){
    const candidates=runs.workflow_runs
      .filter(r=>r.name===name && r.head_sha===commitSha &&
        r.event==='push' && r.head_branch==='main' &&
        Number.isSafeInteger(r.id) && r.id>0)
      .sort((a,b)=>b.id-a.id);
    if(!candidates.length){
      throw Error(`Production native/security CI missing on exact main SHA: ${name}`);
    }
    const latest=candidates[0];
    if(latest.status!=='completed' || latest.conclusion!=='success'){
      throw Error(`Production native/security CI not green: ${name} (${latest.status}/${latest.conclusion})`);
    }
    proven[name]={id:latest.id,sha:latest.head_sha,conclusion:latest.conclusion};
  }
  return proven;
}

function loadJson(path){
  if (!lstatSync(path).isFile() || lstatSync(path).isSymbolicLink()){
    throw Error('Evidence path must be a regular non-symlink file');
  }
  return JSON.parse(readFileSync(path,'utf8'));
}
function fileHash(path) {
  if (!lstatSync(path).isFile() || lstatSync(path).isSymbolicLink()){
    throw Error('Physical device evidence cannot be symlinked');
  }
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

export function verifyDeviceReceipts(receipts, trust, commitSha, {hashFile=fileHash}={}) {
  if(!receipts || receipts.schema_version!==1 ||
      !Array.isArray(receipts.attestations) || !Array.isArray(trust?.revoked_keys) ||
      !trust?.trusted_keys || trust.schema_version!==1){
    throw Error('Missing signed physical-device QA receipt collection / trust store');
  }
  const verified=new Set();
  for(const receipt of receipts.attestations){
    const keys=['schema_version','commit_sha','platform','device_model','os_version',
      'device_id_sha256','tdlib_sha256','app_sha256','test_dc','tests',
      'reviewer_key_id','signed_at','signature_ed25519'];
    if(!receipt || Object.keys(receipt).sort().join('|')!==keys.sort().join('|') ||
      receipt.schema_version!==1 || receipt.commit_sha!==commitSha ||
      !REQUIRED_PLATFORMS.includes(receipt.platform) || !receipt.test_dc ||
      !SHA64.test(receipt.device_id_sha256)||!SHA64.test(receipt.tdlib_sha256)||
      !SHA64.test(receipt.app_sha256) || typeof receipt.device_model!=='string' ||
      !receipt.device_model.trim() || typeof receipt.os_version!=='string' ||
      !receipt.os_version.trim() || !Array.isArray(receipt.tests)){
      throw Error('Invalid physical-device QA receipt or wrong SHA');
    }
    if(verified.has(receipt.platform)) throw Error('Duplicate QA platform receipt');
    if(trust.revoked_keys.includes(receipt.reviewer_key_id)){
      throw Error('QA reviewer key is revoked');
    }
    const signer=trust.trusted_keys[receipt.reviewer_key_id];
    if(!signer || signer.status!=='trusted' ||
        typeof signer.public_key_spki_der_b64!=='string'){
      throw Error('Unknown QA reviewer');
    }
    const tests=new Set();
    for(const item of receipt.tests){
      if(!item || Object.keys(item).sort().join('|')!==
          ['test_id','result','artifact_path','artifact_sha256'].sort().join('|') ||
        !DEVICE_TESTS.includes(item.test_id) || tests.has(item.test_id) ||
        item.result!=='passed' || !SHA64.test(item.artifact_sha256) ||
        typeof item.artifact_path!=='string' ||
        !item.artifact_path.startsWith('qa/evidence/') ||
        item.artifact_path.includes('..') || item.artifact_path.includes('\\') ||
        hashFile(item.artifact_path)!==item.artifact_sha256){
        throw Error('QA test missing, duplicated, failed, or evidence hash differs');
      }
      tests.add(item.test_id);
    }
    if(!DEVICE_TESTS.every(id=>tests.has(id))){
      throw Error('Required physical device test omitted');
    }
    const unsigned={...receipt}; delete unsigned.signature_ed25519;
    let valid=false;
    try{
      const publicKey=createPublicKey({key:Buffer.from(signer.public_key_spki_der_b64,'base64'),
        format:'der',type:'spki'});
      valid=publicKey.asymmetricKeyType==='ed25519' &&
        verify(null,Buffer.from(canonical(unsigned)),publicKey,
          Buffer.from(receipt.signature_ed25519,'base64'));
    }catch{/* fail closed */}
    if(!valid) throw Error('Physical QA receipt has invalid Ed25519 signature');
    verified.add(receipt.platform);
  }
  if(!REQUIRED_PLATFORMS.every(platform=>verified.has(platform))){
    throw Error('Physical Android AND iPhone reports required');
  }
  return {platforms:[...verified],tests_per_platform:DEVICE_TESTS.length};
}

export function verifyFeatureCoverage(catalog, matrix) {
  if(catalog?.legacy_plugins?.length!==105 ||
      catalog.total_claimed!==105 ||
      !Array.isArray(matrix?.features) || matrix.features.length<1){
    throw Error('Feature catalog is incomplete');
  }
  const unique=new Set();
  for(const item of catalog.legacy_plugins){
    if(unique.has(item.legacy_number)||item.legacy_number<1||
       item.legacy_number>105){
      throw Error('Duplicate/out-of-range plugin feature');
    }
    unique.add(item.legacy_number);
    if(['desktop','android','ios'].some(p=>item[p]!=='device_verified')){
      throw Error(`Plugin ${item.legacy_number} is not fully cross-platform verified`);
    }
  }
  if(matrix.features.some(f=>f.status!=='device_verified' ||
    !Array.isArray(f.evidence) ||
    !REQUIRED_PLATFORMS.every(p=>f.evidence.some(e=>e.platform===p)))){
    throw Error('Mobile feature parity and device evidence are incomplete');
  }
  return {plugins:105,mobile_features:matrix.features.length};
}

export function verifyScopedInventory(scope, catalog, {release = false} = {}) {
  const entries=scope?.entries;
  if(scope?.schema_version!==1 || scope.catalog_claim_count!==105 ||
      !Array.isArray(entries) || entries.length!==105 ||
      catalog?.legacy_plugins?.length!==105) {
    throw Error('105-item release approval ledger missing');
  }
  const valid=new Set(catalog.legacy_plugins.map(c=>c.id));
  const canonical=new Set();
  const seen=new Set();
  for(let i=0;i<105;i++){
    const entry=entries[i], claim=catalog.legacy_plugins[i];
    if(!entry || entry.legacy_number!==claim.legacy_number ||
       entry.legacy_id!==claim.id || seen.has(entry.legacy_id) ||
       !valid.has(entry.canonical_delivery_id) ||
       entry.counts_as_distinct_delivery !==
         (entry.canonical_delivery_id===entry.legacy_id)) {
      throw Error('Ambiguous or duplicated legacy feature ownership');
    }
    seen.add(entry.legacy_id);
    canonical.add(entry.canonical_delivery_id);
    if(release &&
       (entry.approval_status!=='approved' ||
        entry.implementation_status!=='device_verified')) {
      throw Error(`Scope approval / physical delivery missing: ${entry.legacy_id}`);
    }
  }
  if(canonical.size!==scope.unique_delivery_unit_count ||
     canonical.size!==102) {
    throw Error('Canonical feature delivery count has been inflated');
  }
  return {catalog_claims:105,unique_delivery_units:canonical.size};
}

// The 64-capability AyuGram/exDesktop ledger is independent from the older
// 105-claim plugin catalog. Blocked privacy/server-bypass ideas never count as
// delivery. Reviews, signed artifacts and physical evidence must be explicit.
export function verifyCommunityScope(ledger, {release=false,commitSha=null}={}) {
  if(ledger?.schema_version!==2 || ledger?.count!==64 ||
     !Array.isArray(ledger.features) || ledger.features.length!==64) {
    throw Error('64-item community feature acceptance ledger missing');
  }
  const web=ledger.browser_release_gate;
  if(!web || web.schema_version!==1 ||
     !Array.isArray(web.feature_browser_evidence)) {
    throw Error('Independent browser release provenance ledger missing');
  }
  if(release) {
    if(web.exact_commit_sha!==commitSha || !SHA64.test(web.artifact_sha256||'') ||
       !Number.isSafeInteger(web.browser_ci_run_id) ||
       !web.audited_tdweb_version || !/^https:\/\//.test(web.hosted_https_origin||'') ||
       !web.chromium_real_login_verified || !web.firefox_real_login_verified ||
       !web.safari_iphone_real_login_verified ||
       !web.account_logout_and_storage_reviewed ||
       !web.independent_review_approved) {
      throw Error('Browser live-login, origin and signed artifact release checks are missing');
    }
  }
  const seen=new Set(),counts={};
  let eligible=0;
  for(const entry of ledger.features){
    if(!entry || typeof entry.id!=='string' || seen.has(entry.id) ||
       !entry.acceptance?.functional?.length || !entry.acceptance?.negative?.length ||
       !entry.data_handling?.account_isolation || !entry.consent?.activation ||
       !entry.release_review || !entry.platform_behavior ||
       !RELEASE_PLATFORMS.every(p=>entry.platform_behavior[p] &&
          entry.platforms?.[p]) ||
       !entry.platform_behavior.web || !entry.platforms.web) {
      throw Error('Incomplete or duplicated 64-feature acceptance entry');
    }
    seen.add(entry.id);
    counts[entry.status]=(counts[entry.status]||0)+1;
    if(entry.status==='blocked_claim'){
      if(entry.consent.activation!=='not_permitted' ||
         entry.release_review.owner_approved===true) {
        throw Error('Blocked Telegram restrictions may not be approved');
      }
      continue;
    }
    eligible++;
    if(release){
      if(!SHA40.test(commitSha||'') || entry.status!=='device_verified' ||
         entry.release_review.owner_approved!==true ||
         entry.release_review.legal!=='approved' ||
         entry.release_review.security!=='approved' ||
         entry.release_review.privacy!=='approved') {
        throw Error(`Community feature not independently approved: ${entry.id}`);
      }
      if(!Array.isArray(entry.signed_build_evidence) ||
         !Array.isArray(entry.physical_device_evidence) ||
         !RELEASE_PLATFORMS.every(p=>{
           const target=entry.platform_behavior[p];
           if(target.target==='not_applicable') return true;
           return target.verified_on_device===true &&
             entry.platforms[p]==='device_verified' &&
             entry.signed_build_evidence.some(e=>e.platform===p &&
               e.commit_sha===commitSha && e.signature_verified===true &&
               SHA64.test(e.sha256||'')) &&
             entry.physical_device_evidence.some(e=>e.platform===p &&
               e.commit_sha===commitSha && e.reviewer_signature_verified===true &&
               SHA64.test(e.artifact_sha256||''));
         })) {
         throw Error(`Missing per-platform signed/device community feature evidence: ${entry.id}`);
      }
    }
  }
  if(JSON.stringify(Object.entries(counts).sort())!==
     JSON.stringify(Object.entries(ledger.status_totals||{}).sort()) ||
     eligible!==62){
    throw Error('64-feature scope inflated or status counts inconsistent');
  }
  return {community_claims:64,eligible_capabilities:eligible,blocked_claims:2};
}

export function verifyReleaseEvidence({catalog,scope,matrix,community,receipts,qaTrust,
  dependencyReviews,artifactManifest,commitSha,hashFile=fileHash}) {
  // A signed app is not a dependency security audit. Require a separately signed
  // report for all five native platforms AND Web, on the exact release SHA.
  const dependencyStatus=verifyDependencyReviewReceipts(
    dependencyReviews,qaTrust,commitSha,{hashFile});
  const communityStatus=verifyCommunityScope(community,{release:true,commitSha});
  const count=verifyFeatureCoverage(catalog,matrix);
  const scoped=verifyScopedInventory(scope,catalog,{release:true});
  const physical=verifyDeviceReceipts(receipts,qaTrust,commitSha,{hashFile});
  if(artifactManifest?.schema_version!==1 ||
     artifactManifest.commit_sha!==commitSha ||
     !Array.isArray(artifactManifest.platforms)){
    throw Error('Signed release artifacts manifest missing');
  }
  const artifactPlatforms=new Set();
  for(const art of artifactManifest.platforms){
    if(!RELEASE_PLATFORMS.includes(art.platform)||
       artifactPlatforms.has(art.platform) ||
       !art.signature_verified || !SHA64.test(art.sha256) ||
       typeof art.path!=='string' || !art.path.startsWith('qa/evidence/')||
       art.path.includes('..') || art.path.includes('\\') ||
       hashFile(art.path)!==art.sha256){
      throw Error('Signed release artifact is missing or unverified');
    }
    artifactPlatforms.add(art.platform);
  }
  if(!RELEASE_PLATFORMS.every(p=>artifactPlatforms.has(p))){
    throw Error('All five signed desktop/mobile platform artifacts required');
  }
  return {...count,...scoped,...communityStatus,...physical,
    dependency_reviews:dependencyStatus,artifacts:[...artifactPlatforms]};
}

function args(argv){
  const parsed={};
  for(let i=0;i<argv.length;i++){
    if(argv[i]==='--release') {parsed.release=true;continue;}
    if(!argv[i].startsWith('--') || i+1>=argv.length) throw Error('Bad gate arguments');
    parsed[argv[i].slice(2)]=argv[++i];
  }
  return parsed;
}

if(process.argv[1] && import.meta.url===new URL('file://'+process.argv[1]).href){
  try{
    const flags=args(process.argv.slice(2));
    if(!flags['ci-snapshot']||!flags.commit) throw Error('Need --ci-snapshot path --commit SHA');
    const snapshot=loadJson(flags['ci-snapshot']);
    const ci=flags.release?
      verifyProductionCiRuns(snapshot,flags.commit):
      verifyCiRuns(snapshot,flags.commit);
    console.log('EXACT MERGE SHA: all required workflows green',JSON.stringify(ci));
    if(flags.release){
      const status=verifyReleaseEvidence({
        catalog:loadJson('shared/plugins/legacy_catalog.json'),
        scope:loadJson('shared/plugins/release_scope.json'),
        matrix:loadJson('mobile/FEATURE_MATRIX.json'),
        community:loadJson('shared/community_feature_matrix.json'),
        receipts:loadJson('qa/evidence/device_receipts.json'),
        qaTrust:loadJson('qa/evidence/trusted_reviewers.json'),
        dependencyReviews:loadJson('qa/evidence/dependency_reviews.json'),
        artifactManifest:loadJson('qa/evidence/release_artifacts.json'),
        commitSha:flags.commit,
      });
      console.log('RELEASE VERIFIED',JSON.stringify(status));
    }
  }catch(error){
    console.error('RELEASE GATE BLOCKED:',error.message);
    process.exitCode=1;
  }
}
