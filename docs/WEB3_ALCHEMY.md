# Optional Alchemy Web3 wallet viewer (source increment)

**Status:** read-only Web3 source integration and unit tests. Does not modify Telegram/TDLib auth, message data, payment state or signed client release. **No on-chain transaction signing, wallet custody, private keys, seed phrases, wallet connect, or sending cryptocurrency.**

The browser and desktop HTML UI contain an optional \`🌐 Web3\` button. A user supplies any **public EVM address** and chooses Ethereum, Base, or Polygon. Address is kept only in the current UI session and is never stored with Telegram credentials or persisted to localStorage. The UI displays native currency balances, up to 12 NFTs and up to 12 recent incoming transfers. Selecting a different address clears the previous activity baseline. With the panel open, opt-in refresh every 30 seconds compares observed transfer IDs and announces *newly seen* incoming entries in the panel (not push notifications); the first read does not trigger a notification.

### Server-side secret boundary

The UI calls **only the same-origin** \`/api/web3?chain=ethereum&address=0x...&view=balance\`. The standalone local bridge \`web3/readonly_gateway.mjs\` restricts networks, address format, operations, response size, origin, and rate. The **Alchemy API key is exclusively an environment variable** of the Node server, never published into HTML, a Vercel client bundle, localStorage or Git. No caller can submit arbitrary RPC method names or arbitrary upstream URLs. The bridge is restricted to the loopback interface by its launcher.

This bridge is **not a production-hardened public API**: a future public deployment needs authenticated access, durable distributed rate limits, cost controls, independent security review and a verified deployment architecture. The existing Vercel application is deliberately **static-only** and will display a configuration error instead of pretending the API is live. The existing \`vercel.json\`, GitHub Pages domain and DNS settings are not changed.

### Local run (Node.js 22+)

1. Create an Alchemy app enabling Ethereum Mainnet, Base Mainnet, and Polygon PoS Mainnet and obtain its API key. The Alchemy connector currently reports no accessible team, so no live key was provisioned.
2. Set \`ALCHEMY_API_KEY\` privately in your **local shell**, preferably through an OS secret manager. Never put it in project files, screenshots, console logs, GitHub issues or frontend env vars. Do not give it to a browser extension.
3. From the repository root:

\`\`\`sh
npm install --prefix web/browser --ignore-scripts --no-audit --no-fund
node --test tests/web3_alchemy.test.mjs
node scripts/build_browser.mjs
node scripts/serve_web3_browser.mjs
\`\`\`

4. Open \`http://127.0.0.1:8080/\`, then the Web3 panel, select a chain and enter a public address. Only the separate opt-in launcher enables \`/api/web3\`.

### Limitations

- Polygon recent activity lists token/NFT transfers only. Native POL transfer completeness is **not** claimed.
- Recent activity is a bounded Alchemy transfer window, not a fully paginated transaction history or guaranteed real-time on-chain subscription. It may omit internal or unsupported transfers.
- In-panel change detection does not run after closing the panel, quitting the app, losing network access or suspending mobile browsers. This is **not** Alchemy Notify webhooks, OS notifications, or durable delivery.
- NFT artwork is not fetched from untrusted remote hosts; text metadata only.
- Public addresses and lookups are visible to the Alchemy provider as expected. No Telegram data is sent to Alchemy.
- Source checks and mocked tests cannot certify a live API result, real device compatibility, provider quota or exact UI fidelity.
- **No API key** is committed to the repository and no Alchemy team/app is silently provisioned.

Official Alchemy references: [eth_getBalance](https://www.alchemy.com/docs/chains/ethereum/ethereum-api-endpoints/eth-get-balance), [NFTs by owner](https://www.alchemy.com/docs/reference/nft-api-endpoints/nft-api-endpoints/nft-ownership-endpoints/get-nf-ts-for-owner-v-3), [Alchemy transfer reads](https://www.alchemy.com/docs/data/transfers-api/transfers-endpoints/alchemy-get-asset-transfers).
