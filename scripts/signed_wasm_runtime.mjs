// Executable plugin host for Node-backed desktop tooling (not yet wired to Tauri).
// The only executable ABI is pure WASM text.transform_local. No WASI imports.
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { verifyPluginPackage } from './plugin_security.mjs';

const WORKER = fileURLToPath(new URL('./wasm_plugin_worker.mjs', import.meta.url));
const TARGET = {win32: 'windows', darwin: 'macos', linux: 'linux'};
const MAX_INPUT = 1024;
const MAX_OUTPUT = 4096;
const TIMEOUT = 1500;

function copy(value) { return structuredClone(value); }
function assertId(value) {
  if (typeof value !== 'string' ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) || value.length > 64) {
    throw new Error('Invalid plugin identifier');
  }
}

export class SignedWasmRuntime {
  #policy;
  #grants;
  #packages = new Map();
  #active = new Map();
  #hostVersion;
  #platform;
  constructor({policy, grants, hostVersion, platform = TARGET[process.platform]}) {
    if (!['windows', 'macos', 'linux'].includes(platform) ||
        platform !== TARGET[process.platform]) {
      throw new Error('This process runner must use its real desktop platform');
    }
    this.#policy = copy(policy);
    this.#grants = copy(grants);
    this.#hostVersion = hostVersion;
    this.#platform = platform;
  }

  #check(pkg, installedVersion = null) {
    const verified = verifyPluginPackage({
      manifest: pkg.manifest, payload: pkg.payload,
      policy: this.#policy, grants: this.#grants, platform: this.#platform,
      hostVersion: this.#hostVersion, installedVersion
    });
    if (verified.execution_permitted !== true) {
      throw new Error('Only signed pure WASM packages are executable');
    }
    return verified;
  }

  install({manifest, payload}) {
    const pkg = {manifest: copy(manifest), payload: Buffer.from(payload)};
    const previous = this.#packages.get(pkg.manifest.package_id);
    this.#check(pkg, previous?.manifest.package_version || null);
    this.#cancel(pkg.manifest.package_id, 'Plugin version replaced');
    this.#packages.set(pkg.manifest.package_id, pkg);
    return {id: pkg.manifest.package_id, version: pkg.manifest.package_version,
      capability: 'text.transform_local', execution_permitted: true};
  }

  installed() {
    return [...this.#packages.values()].map(pkg => ({
      id: pkg.manifest.package_id, version: pkg.manifest.package_version,
      signer: pkg.manifest.signer_key_id
    }));
  }

  // These methods are host-admin actions; the host must show a real consent prompt.
  // No grant is inferred from a signed package alone.
  setGrants(grants) {
    this.#grants = copy(grants);
    this.#cancelAll('Permission grant changed');
  }

  revokeGrant(id) {
    assertId(id);
    delete this.#grants[id];
    this.#cancel(id, 'Permission revoked');
  }

  updateTrustPolicy(policy) {
    this.#policy = copy(policy);
    this.#cancelAll('Trust policy changed');
  }

  revokePackage(id) {
    assertId(id);
    this.#policy.revoked_packages = [
      ...new Set([...(this.#policy.revoked_packages || []), id])
    ];
    this.#cancel(id, 'Package revoked');
  }

  revokeSigner(keyId) {
    assertId(keyId);
    this.#policy.revoked_signers = [
      ...new Set([...(this.#policy.revoked_signers || []), keyId])
    ];
    for (const [id, pkg] of this.#packages) {
      if (pkg.manifest.signer_key_id === keyId) this.#cancel(id, 'Signer revoked');
    }
  }

  remove(id) {
    assertId(id);
    this.#cancel(id, 'Plugin removed');
    this.#packages.delete(id);
    delete this.#grants[id];
  }

  #cancel(id, reason) {
    const active = this.#active.get(id);
    if (!active) return;
    for (const item of [...active]) item.reject(new Error(reason));
  }

  #cancelAll(reason) {
    for (const id of this.#active.keys()) this.#cancel(id, reason);
  }

  async run(id, text, {timeoutMs = TIMEOUT} = {}) {
    assertId(id);
    const pkg = this.#packages.get(id);
    if (!pkg) throw new Error('Plugin is not installed');
    if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > MAX_INPUT ||
        !Number.isInteger(timeoutMs) || timeoutMs < 50 || timeoutMs > 5000) {
      throw new Error('Invalid local text or timeout');
    }
    this.#check(pkg); // Re-evaluate signature, permissions and revocations every run.
    return new Promise((resolve, reject) => {
      // Child receives only WASM bytes and local text. No tokens or host secrets.
      const child = spawn(process.execPath, ['--max-old-space-size=64', WORKER], {
        shell: false, windowsHide: true, cwd: tmpdir(), env: {},
        stdio: ['pipe', 'pipe', 'pipe']
      });
      let finished = false;
      let output = '';
      let errorOutput = '';
      const active = this.#active.get(id) || new Set();
      this.#active.set(id, active);
      let timer;
      const item = {reject: error => settle(error)};
      active.add(item);

      function settle(error, result) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        active.delete(item);
        if (!active.size) {
          // The containing runtime will also drop the empty set in finally.
        }
        if (child.exitCode === null && !child.killed) child.kill('SIGKILL');
        if (error) reject(error); else resolve(result);
      }
      timer = setTimeout(() => settle(new Error('WASM execution timed out')), timeoutMs);
      child.on('error', error => settle(error));
      child.stdout.on('data', chunk => {
        output += chunk.toString('utf8');
        if (output.length > 16384) settle(new Error('WASM runner output exceeded limit'));
      });
      child.stderr.on('data', chunk => {
        errorOutput = (errorOutput + chunk.toString('utf8')).slice(0, 1024);
      });
      child.on('close', code => {
        if (finished) return;
        if (code !== 0) return settle(new Error('WASM execution rejected: ' +
          errorOutput.slice(0, 180)));
        try {
          const parsed = JSON.parse(output);
          if (Object.keys(parsed).length !== 1 ||
              typeof parsed.text !== 'string' ||
              Buffer.byteLength(parsed.text, 'utf8') > MAX_OUTPUT) {
            throw new Error('Invalid WASM response');
          }
          settle(null, parsed.text);
        } catch (error) { settle(error); }
      });
      child.stdin.on('error', error => { if (!finished) settle(error); });
      child.stdin.end(JSON.stringify({
        wasm_b64: pkg.payload.toString('base64'), text
      }));
    }).finally(() => {
      const records = this.#active.get(id);
      if (records && !records.size) this.#active.delete(id);
    });
  }
}
