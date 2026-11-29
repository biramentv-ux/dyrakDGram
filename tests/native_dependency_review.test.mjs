import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {canonical} from '../scripts/plugin_security.mjs';
import {REVIEW_PLATFORMS,verifyDependencyReviewReceipts,
  provisionalDependencyReport} from '../scripts/native_dependency_review.mjs';

const sha='c'.repeat(40);
const hash=createHash('sha256').update('immutable independent report fixture').digest('hex');
function approvedFixture(){
  const key=generateKeyPairSync('ed25519');
  const trust={schema_version:1,revoked_keys:[],trusted_keys:{
    auditor:{status:'trusted',role:'independent_dependency_reviewer',
      public_key_spki_der_b64:key.publicKey.export({type:'spki',format:'der'}).toString('base64')}
  }};
  const signPlatform=platform=>{
    const receipt={schema_version:1,commit_sha:sha,platform,
      report_path:'qa/evidence/dependencies-'+platform+'.json',
      report_sha256:hash,reviewer_key_id:'auditor',
      reviewed_at:'2026-11-29T15:00:00Z',decision:'approved'};
    return {...receipt,signature_ed25519:sign(null,Buffer.from(canonical(receipt)),
      key.privateKey).toString('base64')};
  };
  return {trust,signPlatform,reviews:{schema_version:1,
    reviews:REVIEW_PLATFORMS.map(signPlatform)}};
}

test('six separate trusted Ed25519 reports are required for dependency approval',()=>{
  const {trust,reviews}=approvedFixture();
  const verified=verifyDependencyReviewReceipts(reviews,trust,sha,{hashFile:()=>hash});
  assert.equal(verified.signed_reports,6);
  assert.deepEqual([...verified.platforms].sort(), [...REVIEW_PLATFORMS].sort());
  reviews.reviews.pop();
  assert.throws(()=>verifyDependencyReviewReceipts(reviews,trust,sha,{hashFile:()=>hash}),
    /Missing independently reviewed dependencies/);
});

test('tampering, wrong SHA, revoked key and untrusted reviewer fail closed',()=>{
  const {trust,reviews,signPlatform}=approvedFixture();
  // Sign the duplicate platform with a valid signature so duplicate detection
  // is tested independently of Ed25519 tamper detection.
  reviews.reviews[0]=signPlatform('ios');
  assert.throws(()=>verifyDependencyReviewReceipts(reviews,trust,sha,{hashFile:()=>hash}),/duplicate/i);
  reviews.reviews[0]=signPlatform('windows');
  reviews.reviews[0].report_sha256='f'.repeat(64);
  assert.throws(()=>verifyDependencyReviewReceipts(reviews,trust,sha,{hashFile:()=>hash}),/hash mismatch/);
  reviews.reviews[0]=signPlatform('windows');
  reviews.reviews[0].reviewed_at='2099-01-01T00:00:00Z';
  assert.throws(()=>verifyDependencyReviewReceipts(reviews,trust,sha,{hashFile:()=>hash}),/Ed25519 signature/);
  reviews.reviews[0]=signPlatform('windows');
  trust.revoked_keys.push('auditor');
  assert.throws(()=>verifyDependencyReviewReceipts(reviews,trust,sha,{hashFile:()=>hash}),/revoked/);
  trust.revoked_keys=[];
  trust.trusted_keys.auditor.role='ci_build_bot';
  assert.throws(()=>verifyDependencyReviewReceipts(reviews,trust,sha,{hashFile:()=>hash}),/independent dependency reviewer/);
  assert.throws(()=>verifyDependencyReviewReceipts(reviews,trust,'bad',{hashFile:()=>hash}),/Missing independently signed/);
});

test('provisional report is explicit about unresolved external dependencies and legacy OpenSSL',()=>{
  const tdlib=JSON.parse(readFileSync(new URL('../mobile/native/tdlib.lock.json',import.meta.url)));
  const toolchains=JSON.parse(readFileSync(new URL('../mobile/native/multiplatform-build.lock.json',import.meta.url)));
  const appleScript=readFileSync(new URL('../scripts/build_official_tdlib_apple.sh',import.meta.url),'utf8');
  const report=provisionalDependencyReport({tdlib,toolchains,appleScript,sha});
  assert.equal(report.production_release_approved,false);
  assert.equal(report.independent_security_review_verified,false);
  assert.equal(report.actual_signed_packages_verified,false);
  assert.ok(report.blockers.some(s=>s.includes('OpenSSL 3.1.5')));
  assert.ok(report.blockers.some(s=>s.includes('SQLite')));
  assert.ok(report.packages.some(p=>p.name==='TDLib' && p.security_approved===false));
  assert.throws(()=>provisionalDependencyReport({
    tdlib:{...tdlib,source:{...tdlib.source,git_tree:'not-pinned'}},
    toolchains,appleScript,sha}),/missing or malformed/);
});

test('the strict release gate imports actual signed dependency evidence verification',()=>{
  const gate=readFileSync(new URL('../scripts/release_gate.mjs',import.meta.url),'utf8');
  assert.match(gate,/verifyDependencyReviewReceipts/);
  assert.match(gate,/qa\/evidence\/dependency_reviews\.json/);
  const registry=JSON.parse(readFileSync(new URL('../qa/evidence/dependency_reviews.json',import.meta.url)));
  assert.equal(registry.reviews.length,0,'No independent reviews may be invented by CI');
  const trust=JSON.parse(readFileSync(new URL('../qa/evidence/trusted_reviewers.json',import.meta.url)));
  assert.deepEqual(trust.trusted_keys,{});
});

test('automated vulnerability checks do not waive independent review',()=>{
  const flow=readFileSync(new URL('../.github/workflows/dependency-security.yml',import.meta.url),'utf8');
  assert.match(flow,/actions\/dependency-review-action@v5/);
  assert.match(flow,/cargo install cargo-audit --version 0\.23\.0 --locked/);
  assert.match(flow,/cargo audit --json/);
  assert.match(flow,/cargo generate-lockfile/);
  assert.match(flow,/PROVISIONAL: generated Cargo.lock/);
  assert.match(flow,/npm audit --prefix web\/browser --omit=dev --audit-level=high/);
  assert.match(flow,/npm install --prefix web\/browser --package-lock-only/);
  assert.match(flow,/NOT production provenance/);
  assert.doesNotMatch(flow,/Reject missing browser dependency lock/);
  assert.doesNotMatch(flow,/continue-on-error: true/);
  assert.doesNotMatch(flow,/\|\| true/);
});
