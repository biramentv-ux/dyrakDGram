// Offline, fail-closed package admission PRE-FLIGHT. This does not load plugins.
// Ed25519 authenticity, capability grants, revocation and downgrade protection.
import { createHash, createPublicKey, verify } from 'node:crypto';
import { readFileSync, lstatSync } from 'node:fs';

const PLATFORMS = new Set(['windows', 'macos', 'linux', 'android', 'ios', 'web']);
const CAPABILITIES = new Set(['composer.insert_manually', 'text.transform_local']);
const DENIED_PREFIXES = ['payments.', 'premium.', 'stars.', 'spotify.download',
  'telegram.credentials', 'telegram.send', 'native.', 'exec.', 'network.'];
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHA = /^[a-f0-9]{64}$/;

function exactKeys(obj, expected) {
  if (typeof obj !== 'object' || obj === null || Array.isArray(obj) ||
      Object.keys(obj).some(key => !expected.includes(key)) ||
      expected.some(key => !Object.hasOwn(obj, key))) {
    throw Error('Package schema mismatch');
  }
}

function semver(text) {
  if (typeof text !== 'string' || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(text)) {
    throw Error('Only stable numeric semver versions supported');
  }
  return text.split('.').map(Number);
}

function compareVersion(a, b) {
  const av = semver(a), bv = semver(b);
  for (let i = 0; i < 3; i++) {
    if (!Number.isSafeInteger(av[i]) || !Number.isSafeInteger(bv[i])) {
      throw Error('Version component overflow');
    }
    if (av[i] !== bv[i]) return Math.sign(av[i] - bv[i]);
  }
  return 0;
}

export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' +
      canonical(value[k])).join(',') + '}';
  }
  if (value === null || typeof value === 'boolean' || typeof value === 'string' ||
      (typeof value === 'number' && Number.isFinite(value))) return JSON.stringify(value);
  throw Error('Invalid non-JSON signed field');
}

function validateStringArray(value, permitted) {
  if (!Array.isArray(value) || !value.length || new Set(value).size !== value.length ||
      value.some(v => typeof v !== 'string' || !permitted.has(v))) {
    throw Error('Invalid or repeated package attribute');
  }
}

export function verifyPluginPackage({manifest, payload, policy, grants, platform,
  hostVersion, installedVersion = null}) {
  exactKeys(manifest, ['schema_version', 'package_id', 'package_version',
    'minimum_host_version', 'platforms', 'capabilities', 'execution_kind',
    'payload_sha256', 'signer_key_id', 'signature_ed25519']);
  if (manifest.schema_version !== 2 ||
      !['data_only', 'wasm_pure'].includes(manifest.execution_kind)) {
    throw Error('Executable/unreviewed plugin kind is blocked');
  }
  if (manifest.execution_kind === 'wasm_pure' &&
      !['windows', 'macos', 'linux'].includes(platform)) {
    throw Error('WASM process runner is desktop-only; mobile/browser are not enabled');
  }
  if (!ID.test(manifest.package_id) || manifest.package_id.length > 64 ||
      !ID.test(manifest.signer_key_id) || manifest.signer_key_id.length > 64) {
    throw Error('Invalid package or signer ID');
  }
  validateStringArray(manifest.platforms, PLATFORMS);
  if (!PLATFORMS.has(platform) || !manifest.platforms.includes(platform)) {
    throw Error('Unsupported platform');
  }
  validateStringArray(manifest.capabilities, CAPABILITIES);
  if (manifest.capabilities.some(cap => DENIED_PREFIXES.some(prefix => cap.startsWith(prefix)))) {
    throw Error('Prohibited capability');
  }
  const requiredCapability = manifest.execution_kind === 'wasm_pure' ?
    'text.transform_local' : 'composer.insert_manually';
  if (manifest.capabilities.length !== 1 ||
      manifest.capabilities[0] !== requiredCapability) {
    throw Error('Plugin kind/capability mismatch');
  }
  if (!(payload instanceof Uint8Array) || !payload.length ||
      payload.length > (manifest.execution_kind === 'wasm_pure' ? 65536 : 32768)) {
    throw Error('Invalid plugin payload length');
  }
  if (!SHA.test(manifest.payload_sha256) ||
      createHash('sha256').update(payload).digest('hex') !== manifest.payload_sha256) {
    throw Error('Payload SHA256 differs');
  }
  if (compareVersion(hostVersion, manifest.minimum_host_version) < 0) {
    throw Error('Host version too old');
  }
  if (installedVersion && compareVersion(manifest.package_version, installedVersion) <= 0) {
    throw Error('Replay or downgrade detected');
  }
  if (policy.schema_version !== 1 ||
      policy.allow_executable !== (manifest.execution_kind === 'wasm_pure') ||
      !policy.trusted_signers || typeof policy.trusted_signers !== 'object' ||
      !Array.isArray(policy.revoked_signers) || !Array.isArray(policy.revoked_packages) ||
      !policy.minimum_versions || typeof policy.minimum_versions !== 'object') {
    throw Error('Invalid or unsafe host trust policy');
  }
  if (policy.revoked_signers.includes(manifest.signer_key_id) ||
      policy.revoked_packages.includes(manifest.package_id)) {
    throw Error('Signer/package revoked');
  }
  const floor = policy.minimum_versions[manifest.package_id];
  if (floor && compareVersion(manifest.package_version, floor) < 0) {
    throw Error('Version revoked by minimum version floor');
  }
  const signer = policy.trusted_signers[manifest.signer_key_id];
  if (!signer || signer.status !== 'trusted' ||
      typeof signer.public_key_spki_der_b64 !== 'string') {
    throw Error('Signer not trusted');
  }
  const approval = grants?.[manifest.package_id];
  if (!approval || approval.platform !== platform ||
      approval.package_version !== manifest.package_version ||
      approval.payload_sha256 !== manifest.payload_sha256 ||
      approval.user_opt_in !== true ||
      !Array.isArray(approval.capabilities) ||
      approval.capabilities.length !== manifest.capabilities.length ||
      !manifest.capabilities.every(cap => approval.capabilities.includes(cap))) {
    throw Error('Explicit version-bound per-platform opt-in required');
  }
  const body = {...manifest};
  delete body.signature_ed25519;
  if (typeof manifest.signature_ed25519 !== 'string' ||
      !/^[A-Za-z0-9+/]{86}==$/.test(manifest.signature_ed25519)) {
    throw Error('Malformed Ed25519 signature');
  }
  let key;
  try {
    key = createPublicKey({key: Buffer.from(signer.public_key_spki_der_b64, 'base64'),
      format: 'der', type: 'spki'});
  } catch {
    throw Error('Invalid trust-store public key');
  }
  if (key.asymmetricKeyType !== 'ed25519' ||
      !verify(null, Buffer.from(canonical(body), 'utf8'), key,
        Buffer.from(manifest.signature_ed25519, 'base64'))) {
    throw Error('Invalid Ed25519 signature');
  }
  // A true decision authorizes only the separate WASM runner, never JS/Python/native code.
  return {package_id: manifest.package_id, version: manifest.package_version,
    platform, capabilities: [...manifest.capabilities],
    execution_permitted: manifest.execution_kind === 'wasm_pure'};
}

export function verifyFromFiles(manifestPath, payloadPath, policyPath, grantsPath,
    platform, hostVersion, installedVersion = null) {
  for (const path of [manifestPath, payloadPath, policyPath, grantsPath]) {
    if (!lstatSync(path).isFile() || lstatSync(path).isSymbolicLink()) {
      throw Error('Symlinks and non-regular package files are rejected');
    }
  }
  const payload = readFileSync(payloadPath);
  const json = path => JSON.parse(readFileSync(path, 'utf8'));
  return verifyPluginPackage({manifest: json(manifestPath), payload,
    policy: json(policyPath), grants: json(grantsPath), platform, hostVersion,
    installedVersion});
}

if (process.argv[1] && import.meta.url === new URL('file://' + process.argv[1]).href) {
  try {
    const [, , manifest, payload, policy, grants, platform, hostVersion,
      installedVersion] = process.argv;
    if (!hostVersion) throw Error('Usage: node scripts/plugin_security.mjs manifest payload policy grants platform hostVersion [installedVersion]');
    console.log(JSON.stringify(verifyFromFiles(manifest, payload, policy, grants,
      platform, hostVersion, installedVersion), null, 2));
  } catch (error) {
    console.error('PLUGIN ADMISSION BLOCKED:', error.message);
    process.exitCode = 1;
  }
}
