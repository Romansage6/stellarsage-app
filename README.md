# stellarsage-app

The client side of StellarSage: the worker web app, headless demo scripts, and a browser check. Everything here talks to [stellarsage-backend](https://github.com/Romansage6/stellarsage-backend), which settles on [stellarsage-contract](https://github.com/Romansage6/stellarsage-contract).

| Folder | What |
|---|---|
| `app/` | Worker web app (Vite, vanilla JS, Stellar Wallets Kit). Connect a wallet, onboard for free, go online, answer, get paid automatically |
| `demo-agent/` | `ask.js` scripted buyer · `worker-sim.js` scripted worker · `sponsored-demo.js` zero-XLM end-to-end proof |
| `e2e/` | Headless check that the wallet picker opens with no page errors |
| `landing/` | Marketing landing page: one static `index.html`. Preview with `npx serve landing` |

```bash
# worker app (VITE_BACKEND_URL defaults to http://localhost:4000)
cd app && npm install && npm run build      # or: npm run dev

# demo against a running backend
cd demo-agent && npm install && cp .env.example .env   # DEMO_PAYER_SECRET: testnet key with USDC
node worker-sim.js <G-address-with-USDC-trustline> "Paris"
node ask.js "What is the capital of France?"
node sponsored-demo.js                                  # needs FUNDING_PAYER_SECRET

# browser check against a served app
cd e2e && npm install && node run.mjs http://localhost:4000/
```

`app/vite.config.js` must keep `define: { global: 'globalThis' }`. Without it the wallets kit throws "global is not defined" and Connect does nothing.

## StellarSage repositories

| Repo | Role |
|---|---|
| [stellarsage-contract](https://github.com/Romansage6/stellarsage-contract) | Soroban escrow contract: custodies USDC, pays workers or refunds |
| [stellarsage-backend](https://github.com/Romansage6/stellarsage-backend) | Oracle service: HTTP 402 flow, worker dispatch, reconciliation, settlement, gas sponsorship |
| [stellarsage-app](https://github.com/Romansage6/stellarsage-app) | Worker web app, headless demo scripts, e2e check |
| [stellarsage](https://github.com/Romansage6/stellarsage) | Original monorepo, frozen as of 2026-12-04. All development happens in the three repos above |

How they connect: the **app** and **demo scripts** call the **backend** over HTTP/SSE; the **backend** is the only caller of the **contract**'s `resolve`/`refund`; payers sign `submit` on the **contract** directly. Testnet contract: `CA2IFVQOVRHYKB3API5YYAA4OYOUY34WFZ4DZ72KTL7XQ2QIQIJR7PBW`.

## License

Apache-2.0
