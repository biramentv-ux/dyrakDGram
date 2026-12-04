// One short Vercel build entry point: keep source tests and TDWeb bundling fail-closed.
// Vercel's deployment API rejects buildCommand strings longer than 256 chars.
import {spawnSync} from "node:child_process";
import {resolve,dirname} from "node:path";
import {fileURLToPath} from "node:url";
const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const suites=[
  "tests/browser_runtime.test.mjs",
  "tests/recovery_core.test.mjs",
  "tests/recovery_ui.test.mjs",
  "tests/builtin_plugins_stage1.test.mjs",
  "tests/builtin_plugins_ui.test.mjs",
  "tests/builtin_calculator_stage2.test.mjs",
  "tests/ten_pack_core.test.mjs",
  "tests/stage4_legacy_catalog.test.mjs",
  "tests/browser_build.test.mjs",
  "tests/qr_login.test.mjs",
  "tests/signed_wasm_web.test.mjs",
  "tests/i18n_browser.test.mjs",
  "tests/vercel_publish.test.mjs",
  "tests/web3_alchemy.test.mjs",
  "tests/ghost_journal.test.mjs",
  "web/app/app.test.mjs"
];
function execute(args){
  const run=spawnSync(process.execPath,args,{cwd:root,stdio:"inherit",env:process.env});
  if(run.error)throw run.error;
  if(run.status!==0)process.exit(run.status||1);
}
execute(["--test",...suites]);
execute(["scripts/build_browser.mjs"]);
