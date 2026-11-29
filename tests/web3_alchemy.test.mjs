import test from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import {readWallet, formatWei, isEvmAddress, createAlchemyWeb3Handler} from "../web3/readonly_gateway.mjs";
import {validateWeb3Address, newIncomingTransfers} from "../web/app/web3_readonly.js";
import {createBrowserPreview} from "../scripts/serve_browser.mjs";

const addr = "0x1234567890123456789012345678901234567890";
const secret = "TESTONLY_REDACTED_KEY_123456";
test("wallet checks, wei formatting and watch-only transfer baseline", () => {
  assert.equal(isEvmAddress(addr), true);
  assert.equal(validateWeb3Address(addr), true);
  assert.equal(isEvmAddress("0x123"), false);
  assert.equal(formatWei("0xde0b6b3a7640000"), "1");
  assert.equal(formatWei(1234500000000000000n), "1.2345");
  assert.deepEqual(newIncomingTransfers(null, [{id:"a"}]), []);
  assert.deepEqual(newIncomingTransfers([{id:"a"}], [{id:"a"},{id:"b"}]), [{id:"b"}]);
});
test("fixed eth_getBalance RPC, no arbitrary chain, method or wallet", async () => {
  let seen;
  const fetchImpl = async (url, init) => {
    seen = {url, init};
    return {ok: true, json: async () => ({jsonrpc:"2.0", result:"0xde0b6b3a7640000"})};
  };
  const balance = await readWallet({apiKey:secret,chain:"base",address:addr,view:"balance",fetchImpl});
  assert.equal(balance.balance,"1");
  assert.equal(balance.symbol,"ETH");
  assert.match(seen.url,/^https:\/\/base-mainnet\.g\.alchemy\.com\/v2\//);
  assert.deepEqual(JSON.parse(seen.init.body).params,[addr,"latest"]);
  assert.equal(JSON.parse(seen.init.body).method,"eth_getBalance");
  await assert.rejects(readWallet({apiKey:secret,chain:"localhost",address:addr,view:"balance",fetchImpl}),/Invalid/);
  await assert.rejects(readWallet({apiKey:secret,chain:"ethereum",address:"../",view:"balance",fetchImpl}),/Invalid/);
  await assert.rejects(readWallet({apiKey:secret,chain:"ethereum",address:addr,view:"send",fetchImpl}),/Invalid/);
});
test("nft metadata is capped and sanitized; transfers only target entered recipient", async () => {
  const nft = await readWallet({apiKey:secret,chain:"ethereum",address:addr,view:"nfts",
    fetchImpl:async (url) => {
      assert.match(url,/^https:\/\/eth-mainnet\.g\.alchemy\.com\/nft\/v3\//);
      assert.match(url,/pageSize=12/);
      return {ok:true,json:async()=>({ownedNfts:[{name:"Wolf",tokenId:"2",contract:{address:addr}}]})};
    }});
  assert.deepEqual(nft.items[0],{name:"Wolf",contract:addr,tokenId:"2",collection:""});
  const tx = await readWallet({apiKey:secret,chain:"polygon",address:addr,view:"transfers",
    fetchImpl:async(url,init)=>{
      const payload=JSON.parse(init.body);
      assert.equal(payload.method,"alchemy_getAssetTransfers");
      assert.equal(payload.params[0].toAddress,addr);
      assert.deepEqual(payload.params[0].category,["erc20","erc721","erc1155"]);
      return {ok:true,json:async()=>({result:{transfers:[
        {hash:"0x"+"a".repeat(64),uniqueId:"id:1",asset:"USDC",category:"erc20",value:2,
          metadata:{blockTimestamp:"2026-11-28T14:00:00Z"}},
        {hash:"not-a-hash",category:"external"}
      ]}})};
    }});
  assert.equal(tx.tokenOnly,true);
  assert.equal(tx.items.length,1);
  assert.equal(tx.items[0].id,"id:1");
});
test("missing Alchemy key refuses live read without making network request", async () => {
  await assert.rejects(readWallet({chain:"ethereum",address:addr,view:"balance",apiKey:"",
    fetchImpl:()=>{throw Error("upstream must not run");}}),/not configured/);
});
test("same-origin API handler hides key, rejects writes and malformed queries", async () => {
  const handler=createAlchemyWeb3Handler({apiKey:secret,fetchImpl: async() =>
    ({ok:true,json:async()=>({result:"0x1"})})});
  const server=createServer(handler);
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  try {
    const base="http://127.0.0.1:"+server.address().port;
    const valid=await fetch(base+"/api/web3?view=balance&chain=ethereum&address="+addr);
    assert.equal(valid.status,200);
    const payload=await valid.text();
    assert.doesNotMatch(payload,/TESTONLY_REDACTED_KEY/);
    const denied=await fetch(base+"/api/web3?view=send&chain=ethereum&address="+addr);
    assert.equal(denied.status,400);
    const body=await fetch(base+"/api/web3?view=balance&chain=ethereum&address="+addr,{method:"POST"});
    assert.equal(body.status,405);
    const cross=await fetch(base+"/api/web3?view=balance&chain=ethereum&address="+addr,
      {headers:{Origin:"https://untrusted.example"}});
    assert.equal(cross.status,403);
  } finally {await new Promise(resolve=>server.close(resolve));}
});
test("existing local preview keeps /api/web3 disabled by default",async()=>{
 const server=createBrowserPreview();
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 try{
  const r=await fetch("http://127.0.0.1:"+server.address().port+"/api/web3?chain=ethereum");
  assert.equal(r.status,400);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
test("optional panel exists in shared HTML and source never holds server key",()=>{
 const html=readFileSync(new URL("../web/app/index.html",import.meta.url),"utf8");
 const js=readFileSync(new URL("../web/app/web3_readonly.js",import.meta.url),"utf8");
 const server=readFileSync(new URL("../scripts/serve_web3_browser.mjs",import.meta.url),"utf8");
 assert.match(html,/id="web3-panel"/);
 assert.match(html,/src="web3_readonly\.js"/);
 assert.match(html,/id="web3-open"/);
 assert.match(js,/\/api\/web3\?/);
 assert.doesNotMatch(js,/ALCHEMY_API_KEY|localStorage|sendTransaction|privateKey/);
 assert.match(server,/ALCHEMY_API_KEY/);
});
