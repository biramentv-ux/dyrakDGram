// Separate opt-in local preview: same-origin TDWeb static files + Alchemy read-only API.
// Nothing in the standard browser preview or public static Vercel site changes.
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {createBrowserPreview} from "./serve_browser.mjs";
import {createAlchemyWeb3Handler} from "../web3/readonly_gateway.mjs";
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.env.ALCHEMY_API_KEY) throw Error("Set ALCHEMY_API_KEY in the local environment before starting Web3 preview");
  const port = Number(process.env.DYRAK_WEB_PORT || 8080);
  if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) throw Error("Invalid preview port");
  createBrowserPreview({apiHandler: createAlchemyWeb3Handler()}).listen(port, "127.0.0.1", () => {
    console.log("Optional local Web3 preview: http://127.0.0.1:" + port);
    console.log("Alchemy key remains on the local server; never copy it into frontend files.");
  });
}
