// Trusted child-process harness for zero-import pure WebAssembly plugins.
// Never pass Telegram credentials, TDLib instances, filesystem handles or native bindings.
import { stdin, stdout, stderr } from 'node:process';

const MAX_WASM = 65536;
const MAX_PAGES = 16;
const INPUT_OFFSET = 4096;
const MAX_INPUT = 1024;
const MAX_OUTPUT = 4096;

function fail(message) { throw new Error(message); }

function leb(bytes, cursor, end) {
  let value = 0;
  let shift = 0;
  for (let i = 0; i < 5; i++) {
    if (cursor.pos >= end) fail('Truncated WASM section');
    const current = bytes[cursor.pos++];
    // Avoid overflow or non-canonical encodings.
    if (i === 4 && (current & 0xf0) !== 0) fail('Oversized WASM integer');
    value += (current & 0x7f) * 2 ** shift;
    if (!(current & 0x80)) {
      if (i && current === 0) fail('Non-minimal WASM integer');
      return value;
    }
    shift += 7;
  }
  fail('Oversized WASM integer');
}

// Enforce a bounded *declared* linear memory before compiling untrusted bytes.
export function validateWasm(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 8 ||
      bytes.length > MAX_WASM || Buffer.from(bytes.subarray(0, 8)).toString('hex') !==
      '0061736d01000000') fail('Invalid WASM v1 binary or size');
  const cursor = {pos: 8};
  let foundMemory = false;
  while (cursor.pos < bytes.length) {
    const kind = bytes[cursor.pos++];
    const size = leb(bytes, cursor, bytes.length);
    const end = cursor.pos + size;
    if (end > bytes.length) fail('Truncated WASM section');
    if (kind === 5) {
      if (foundMemory) fail('Duplicate memory section');
      foundMemory = true;
      if (leb(bytes, cursor, end) !== 1 || leb(bytes, cursor, end) !== 1) {
        fail('One bounded non-shared WASM32 memory is required');
      }
      const initial = leb(bytes, cursor, end);
      const maximum = leb(bytes, cursor, end);
      if (initial < 1 || initial > MAX_PAGES ||
          maximum < initial || maximum > MAX_PAGES || cursor.pos !== end) {
        fail('WASM memory must have a 1..16 page maximum');
      }
    }
    cursor.pos = end;
  }
  if (!foundMemory) fail('WASM must declare bounded memory');
}

async function main() {
  const chunks = [];
  let length = 0;
  for await (const chunk of stdin) {
    length += chunk.length;
    if (length > 100000) fail('Oversized runner request');
    chunks.push(chunk);
  }
  const args = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!args || typeof args !== 'object' || typeof args.wasm_b64 !== 'string' ||
      typeof args.text !== 'string' || Buffer.byteLength(args.text, 'utf8') > MAX_INPUT) {
    fail('Invalid plugin request');
  }
  const bytes = Buffer.from(args.wasm_b64, 'base64');
  if (bytes.toString('base64') !== args.wasm_b64) fail('Invalid base64 WASM');
  validateWasm(bytes);
  const module = await WebAssembly.compile(bytes);
  if (WebAssembly.Module.imports(module).length !== 0) {
    fail('WASM imports forbidden, including WASI and network');
  }
  const exports = WebAssembly.Module.exports(module);
  if (exports.length !== 2 ||
      !exports.some(x => x.name === 'memory' && x.kind === 'memory') ||
      !exports.some(x => x.name === 'transform' && x.kind === 'function')) {
    fail('WASM exports must be exactly memory and transform');
  }
  const instance = await WebAssembly.instantiate(module, {});
  const memory = instance.exports.memory;
  const transform = instance.exports.transform;
  if (!(memory instanceof WebAssembly.Memory) || typeof transform !== 'function' ||
      memory.buffer.byteLength > MAX_PAGES * 65536 ||
      memory.buffer.byteLength < INPUT_OFFSET + MAX_OUTPUT) {
    fail('Invalid WASM memory or entrypoint');
  }
  const input = Buffer.from(args.text, 'utf8');
  new Uint8Array(memory.buffer, INPUT_OFFSET, MAX_OUTPUT).fill(0);
  new Uint8Array(memory.buffer, INPUT_OFFSET, input.length).set(input);
  const resultLength = transform(INPUT_OFFSET, input.length);
  if (!Number.isInteger(resultLength) || resultLength < 0 ||
      resultLength > MAX_OUTPUT ||
      memory.buffer.byteLength > MAX_PAGES * 65536) {
    fail('Invalid plugin output length or memory growth');
  }
  const result = new Uint8Array(memory.buffer, INPUT_OFFSET, resultLength);
  const text = new TextDecoder('utf-8', {fatal: true}).decode(result);
  stdout.write(JSON.stringify({text}) + '\n');
}

main().catch(error => {
  stderr.write('WASM_PLUGIN_ERROR: ' + String(error.message).slice(0, 200) + '\n');
  process.exitCode = 1;
});
