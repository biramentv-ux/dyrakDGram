#!/usr/bin/env node
// Manual, consent-gated local executable plugin runner.
// Usage: node scripts/run_signed_wasm_plugin.mjs manifest.json module.wasm policy.json grants.json "text"
import { readFileSync, lstatSync } from 'node:fs';
import { SignedWasmRuntime } from './signed_wasm_runtime.mjs';

function readRegular(path, maxBytes) {
  const kind = lstatSync(path);
  if (!kind.isFile() || kind.isSymbolicLink() || kind.size > maxBytes) {
    throw new Error('Refusing symlink, non-regular or oversized plugin file');
  }
  return readFileSync(path);
}

try {
  const [, , manifestPath, wasmPath, policyPath, grantsPath, input] = process.argv;
  if (!manifestPath || !wasmPath || !policyPath || !grantsPath || input === undefined) {
    throw new Error('Usage: node scripts/run_signed_wasm_plugin.mjs manifest.json module.wasm policy.json grants.json "text"');
  }
  const json = path => JSON.parse(readRegular(path, 32768).toString('utf8'));
  const manifest = json(manifestPath);
  const runtime = new SignedWasmRuntime({
    policy: json(policyPath), grants: json(grantsPath), hostVersion: '0.4.0'
  });
  const entry = runtime.install({manifest, payload: readRegular(wasmPath, 65536)});
  // The grants file is an external, explicit consent record, not automatically generated.
  const result = await runtime.run(entry.id, input);
  process.stdout.write(result + '\n');
} catch (error) {
  process.stderr.write('PLUGIN EXECUTION BLOCKED: ' + String(error.message) + '\n');
  process.exitCode = 1;
}
