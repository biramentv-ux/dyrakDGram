// Optional, read-only Alchemy bridge. Do not expose API keys to the browser.
const NETWORKS = Object.freeze({
  ethereum: Object.freeze({hostname: "eth-mainnet.g.alchemy.com", symbol: "ETH"}),
  base: Object.freeze({hostname: "base-mainnet.g.alchemy.com", symbol: "ETH"}),
  polygon: Object.freeze({hostname: "polygon-mainnet.g.alchemy.com", symbol: "POL"})
});
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const HASH = /^0x[0-9a-fA-F]{64}$/;
const KEY = /^[a-zA-Z0-9_-]{8,128}$/;
const VIEWS = new Set(["balance", "nfts", "transfers"]);
export const web3Chains = Object.keys(NETWORKS);
export const isEvmAddress = value => typeof value === "string" && ADDRESS.test(value);

export function formatWei(value) {
  const wei = BigInt(value);
  if (wei < 0n) throw Error("Invalid balance");
  const whole = wei / 1000000000000000000n;
  const fraction = String(wei % 1000000000000000000n).padStart(18, "0").replace(/0+$/, "");
  return String(whole) + (fraction ? "." + fraction : "");
}
function trim(value, max = 100) {
  return typeof value === "string" ? value.slice(0, max) : "";
}
async function fromAlchemy(fetchImpl, url, options) {
  // These URLs are constructed solely from a fixed allowlist and a server-only key.
  const response = await fetchImpl(url, {...options, signal: AbortSignal.timeout(10000)});
  if (!response.ok) throw Error("Blockchain provider is unavailable");
  const data = await response.json();
  if (!data || typeof data !== "object" || data.error) throw Error("Blockchain provider rejected the request");
  return data;
}
export async function readWallet({apiKey, chain, address, view, fetchImpl = fetch}) {
  if (!NETWORKS[chain] || !isEvmAddress(address) || !VIEWS.has(view)) {
    throw Object.assign(Error("Invalid chain, address or operation"), {statusCode: 400});
  }
  if (typeof apiKey !== "string" || !KEY.test(apiKey)) {
    throw Object.assign(Error("Alchemy is not configured on this server"), {statusCode: 503});
  }
  const network = NETWORKS[chain], server = "https://" + network.hostname;
  if (view === "nfts") {
    const url = server + "/nft/v3/" + apiKey + "/getNFTsForOwner?owner=" +
      encodeURIComponent(address) + "&withMetadata=true&pageSize=12";
    const data = await fromAlchemy(fetchImpl, url, {method: "GET"});
    return {chain, address, view, items: (Array.isArray(data.ownedNfts) ? data.ownedNfts : [])
      .slice(0, 12).map(nft => ({
        name: trim(nft.name || nft.title || "NFT", 100),
        contract: trim(nft.contract?.address, 42),
        tokenId: trim(String(nft.tokenId ?? ""), 90),
        collection: trim(nft.collection?.name || "", 100)
      }))};
  }
  const method = view === "balance" ? "eth_getBalance" : "alchemy_getAssetTransfers";
  const params = view === "balance" ? [address, "latest"] : [{
    fromBlock: "0x0", toBlock: "latest", toAddress: address,
    category: chain === "polygon" ? ["erc20", "erc721", "erc1155"] :
      ["external", "erc20", "erc721", "erc1155"],
    withMetadata: true, order: "desc", maxCount: "0xc"
  }];
  const data = await fromAlchemy(fetchImpl, server + "/v2/" + apiKey, {
    method: "POST", headers: {"Content-Type": "application/json"},
    body: JSON.stringify({jsonrpc: "2.0", id: 1, method, params})
  });
  if (view === "balance") {
    if (typeof data.result !== "string" || !/^0x[0-9a-fA-F]+$/.test(data.result))
      throw Error("Blockchain provider returned an invalid balance");
    return {chain, address, view, symbol: network.symbol, balance: formatWei(data.result)};
  }
  const transfers = Array.isArray(data.result?.transfers) ? data.result.transfers : [];
  return {chain, address, view, incomingOnly: true, tokenOnly: chain === "polygon",
    items: transfers.slice(0, 12).filter(t => HASH.test(t.hash || "")).map(t => ({
      id: trim(t.uniqueId || t.hash, 150),
      hash: t.hash, asset: trim(t.asset || "", 35),
      category: trim(t.category, 30), from: trim(t.from, 42),
      value: typeof t.value === "number" && Number.isFinite(t.value) ? t.value : null,
      timestamp: trim(t.metadata?.blockTimestamp, 45)
    }))};
}
export function createAlchemyWeb3Handler({apiKey = process.env.ALCHEMY_API_KEY,
  fetchImpl = fetch, now = Date.now} = {}) {
  const counts = new Map();
  return async function handle(req, res) {
    const headers = {"Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer"};
    function reply(status, value) {
      res.writeHead(status, headers);
      res.end(JSON.stringify(value));
    }
    if (req.method !== "GET") return reply(405, {error: "method_not_allowed"});
    // Same-origin local browser only; no wildcard CORS, credentials or third-party requests.
    if (req.headers["sec-fetch-site"] && !["same-origin", "none"].includes(req.headers["sec-fetch-site"]))
      return reply(403, {error: "cross_origin_forbidden"});
    if (req.headers.origin && !/^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/.test(req.headers.origin))
      return reply(403, {error: "cross_origin_forbidden"});
    const source = req.socket.remoteAddress || "unknown";
    const minute = Math.floor(now() / 60000), state = counts.get(source);
    if (!state || state.minute !== minute) counts.set(source, {minute, count: 1});
    else if (++state.count > 45) return reply(429, {error: "rate_limited"});
    try {
      const u = new URL(req.url, "http://127.0.0.1");
      if (u.pathname !== "/api/web3" || [...u.searchParams.keys()].some(k => !["chain", "address", "view"].includes(k)))
        return reply(400, {error: "invalid_request"});
      const result = await readWallet({apiKey, chain: u.searchParams.get("chain"),
        address: u.searchParams.get("address"), view: u.searchParams.get("view"), fetchImpl});
      return reply(200, result);
    } catch (error) {
      const status = error.statusCode || 502;
      return reply(status, {error: status === 400 ? "invalid_request" :
        status === 503 ? "alchemy_not_configured" : "provider_unavailable"});
    }
  };
}
