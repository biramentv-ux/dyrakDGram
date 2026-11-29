import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync, sign, createHash} from 'node:crypto';
import {canonical} from '../scripts/plugin_security.mjs';
import {verifyCiRuns,verifyProductionCiRuns,PRODUCTION_CI_REQUIRED,
  verifyDeviceReceipts,verifyFeatureCoverage,
  verifyReleaseEvidence,DEVICE_TESTS,verifyScopedInventory,verifyCommunityScope} from '../scripts/release_gate.mjs';
const sha='a'.repeat(40);
function runs() {return {workflow_runs:[
  ...['Telegram Desktop checks','iOS and Android mobile source checks','CodeQL Advanced','Telegram Browser TDWeb checks']
    .map((name,i)=>({name,head_sha:sha,head_branch:'main',
      event:'push',status:'completed',conclusion:'success',id:100+i})),
]};}
test('production release requires ALL official native and security checks on exact main SHA',()=>{
  const all=runs();
  PRODUCTION_CI_REQUIRED.forEach((name,i)=>all.workflow_runs.push({
    name,head_sha:sha,head_branch:'main',event:'push',
    status:'completed',conclusion:'success',id:200+i
  }));
  assert.equal(Object.keys(verifyProductionCiRuns(all,sha)).length,
    4+PRODUCTION_CI_REQUIRED.length);
  assert.throws(()=>verifyProductionCiRuns(runs(),sha),/Production native\/security CI missing/);
  for(const name of PRODUCTION_CI_REQUIRED){
    for(const mutation of [
      {head_sha:'b'.repeat(40)},
      {head_branch:'some-pr'},
      {event:'pull_request'}
    ]){
      const changed=structuredClone(all);
      Object.assign(changed.workflow_runs.find(x=>x.name===name),mutation);
      assert.throws(()=>verifyProductionCiRuns(changed,sha),/Production native\/security CI missing/);
    }
    for(const status of [{status:'queued',conclusion:null},
                         {status:'completed',conclusion:'failure'},
                         {status:'completed',conclusion:'cancelled'}]){
      const changed=structuredClone(all);
      changed.workflow_runs.push({
        ...changed.workflow_runs.find(x=>x.name===name),
        ...status,id:900
      });
      assert.throws(()=>verifyProductionCiRuns(changed,sha),
        /Production native\/security CI not green/);
    }
  }
});
test('strict production gate refuses any missing independently signed dependency audit',()=>{
  const qaTrust={schema_version:1,revoked_keys:[],trusted_keys:{}};
  assert.throws(()=>verifyReleaseEvidence({
    catalog:null,scope:null,matrix:null,community:null,
    receipts:null,qaTrust,dependencyReviews:{schema_version:1,reviews:[]},
    artifactManifest:null,commitSha:sha
  }),/Missing independently reviewed dependencies/);
});

test('requires both CI suites + CodeQL success on the same main commit',()=>{
  assert.equal(Object.keys(verifyCiRuns(runs(),sha)).length,4);
  const bad=runs();bad.workflow_runs[1].head_sha='b'.repeat(40);
  assert.throws(()=>verifyCiRuns(bad,sha),/Missing/);
  const stale=runs();stale.workflow_runs[0].status='in_progress';
  assert.throws(()=>verifyCiRuns(stale,sha),/not green/);
  const pr=runs();pr.workflow_runs[0].event='pull_request';
  assert.throws(()=>verifyCiRuns(pr,sha),/Missing/);
});
test('latest failed re-run blocks even if an earlier run passed',()=>{
  const x=runs();x.workflow_runs.push({...x.workflow_runs[0],id:500,
    conclusion:'failure'});
  assert.throws(()=>verifyCiRuns(x,sha),/not green/);
});
test('fails closed on 105-item feature claims',()=>{
  assert.throws(()=>verifyFeatureCoverage({total_claimed:105,legacy_plugins:[]},
    {features:[{status:'device_verified'}]}),/incomplete/);
  const entries=Array.from({length:105},(_,i)=>({
    legacy_number:i+1,desktop:'device_verified',android:'device_verified',
    ios:'device_verified'
  }));
  assert.deepEqual(verifyFeatureCoverage(
    {total_claimed:105,legacy_plugins:entries},
    {features:[{status:'device_verified',
      evidence:[{platform:'android'},{platform:'ios'}]}]}),
    {plugins:105,mobile_features:1});
  entries[100].ios='source_only';
  assert.throws(()=>verifyFeatureCoverage({total_claimed:105,legacy_plugins:entries},
    {features:[{status:'device_verified'}]}),/not fully/);
});
test('independent QA signature and immutable evidence hashes are mandatory',()=>{
  const pair=generateKeyPairSync('ed25519');
  const content=Buffer.from('fixture-video-hash');
  const hash=createHash('sha256').update(content).digest('hex');
  const tests=DEVICE_TESTS.map(test_id=>({
    test_id,result:'passed',artifact_path:'qa/evidence/fake.bin',artifact_sha256:hash
  }));
  const signReceipt=platform=>{
    const unsigned={schema_version:1,commit_sha:sha,platform,
      device_model:platform==='ios'?'iPhone test':'Android test',
      os_version:'1.0',device_id_sha256:hash,tdlib_sha256:hash,
      app_sha256:hash,test_dc:true,tests,
      reviewer_key_id:'reviewer-one',signed_at:'2026-11-29T00:00:00Z'};
    return {...unsigned,signature_ed25519:sign(null,
      Buffer.from(canonical(unsigned)),pair.privateKey).toString('base64')};
  };
  const receipts={schema_version:1,attestations:[
    signReceipt('ios'),signReceipt('android')]};
  const trust={schema_version:1,revoked_keys:[],trusted_keys:{
    'reviewer-one':{status:'trusted',public_key_spki_der_b64:
      pair.publicKey.export({type:'spki',format:'der'}).toString('base64')}}};
  const hashFile=()=>hash;
  assert.deepEqual(verifyDeviceReceipts(receipts,trust,sha,{hashFile}),
    {platforms:['ios','android'],tests_per_platform:8});
  receipts.attestations[0].device_model='tampered';
  assert.throws(()=>verifyDeviceReceipts(receipts,trust,sha,{hashFile}),/signature/);
  receipts.attestations[0]=signReceipt('ios');
  trust.revoked_keys.push('reviewer-one');
  assert.throws(()=>verifyDeviceReceipts(receipts,trust,sha,{hashFile}),/revoked/);
});

test('105 labels must be accounted for without claiming 105 distinct units',()=>{
  const catalog=JSON.parse(readFileSync(new URL('../shared/plugins/legacy_catalog.json',import.meta.url)));
  const scope=JSON.parse(readFileSync(new URL('../shared/plugins/release_scope.json',import.meta.url)));
  assert.deepEqual(verifyScopedInventory(scope,catalog),
    {catalog_claims:105,unique_delivery_units:102});
  assert.throws(()=>verifyScopedInventory(scope,catalog,{release:true}),/approval/);
  scope.entries[71].canonical_delivery_id='legacy-999';
  assert.throws(()=>verifyScopedInventory(scope,catalog),/Ambiguous/);
});

test('64-feature release gate never confuses source acceptance with physical approval',()=>{
  const ledger=JSON.parse(readFileSync(new URL('../shared/community_feature_matrix.json',import.meta.url),'utf8'));
  assert.deepEqual(verifyCommunityScope(ledger),{
    community_claims:64,eligible_capabilities:62,blocked_claims:2
  });
  assert.throws(()=>verifyCommunityScope(ledger,{release:true,commitSha:sha}),/Browser live-login/);
  const clone=structuredClone(ledger);
  clone.features[0].release_review.owner_approved=true;
  clone.features[0].status='device_verified';
  assert.throws(()=>verifyCommunityScope(clone),/status counts inconsistent/);
  const blocked=structuredClone(ledger);
  const forbidden=blocked.features.find(f=>f.id==='hidden_group_members');
  forbidden.release_review.owner_approved=true;
  assert.throws(()=>verifyCommunityScope(blocked),/Blocked Telegram restrictions/);
  const incomplete=structuredClone(ledger);
  delete incomplete.features[2].acceptance.negative;
  assert.throws(()=>verifyCommunityScope(incomplete),/Incomplete or duplicated/);
});

test('the sixth web platform cannot be certified from a static bundle alone',()=>{
  const ledger=JSON.parse(readFileSync(new URL('../shared/community_feature_matrix.json',import.meta.url),'utf8'));
  assert.deepEqual(verifyCommunityScope(ledger),{
    community_claims:64,eligible_capabilities:62,blocked_claims:2
  });
  assert.throws(()=>verifyCommunityScope(ledger,{release:true,commitSha:sha}),
    /Browser live-login/);
  const incomplete=structuredClone(ledger);
  delete incomplete.features[0].platform_behavior.web;
  assert.throws(()=>verifyCommunityScope(incomplete),/Incomplete or duplicated/);
});
