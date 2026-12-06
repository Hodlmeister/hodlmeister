<p align="center">
  <img src="public/favicon.svg" width="96" height="96" alt="">
</p>

<h1 align="center">Hodlmeister</h1>

<p align="center">
  <b>Your Bitcoin portfolio, on your own machine.</b><br>
  A self-hosted dashboard for your Bitcoin and altcoins, computed from your own trade ledger.<br>
  It runs on your PC or your NAS. Your data never leaves your machine: no account, no cloud, no tracking.
</p>

<p align="center">
  <a href="https://hodlmeister.github.io/hodlmeister/demo/"><img alt="Live demo" src="https://img.shields.io/badge/Live_demo-f7931a?style=for-the-badge&logo=bitcoin&logoColor=white"></a>
  &nbsp;
  <a href="https://hodlmeister.github.io/hodlmeister/quick-start"><img alt="Quick start" src="https://img.shields.io/badge/Quick_start-2ea043?style=for-the-badge&logo=nodedotjs&logoColor=white"></a>
  &nbsp;
  <a href="https://hodlmeister.github.io/hodlmeister/"><img alt="Documentation" src="https://img.shields.io/badge/Documentation-1f6feb?style=for-the-badge&logo=readthedocs&logoColor=white"></a>
</p>
<p align="center"><sub>The demo runs on made-up example trades.</sub></p>
<p align="center">
  <a href="https://github.com/Hodlmeister/hodlmeister/actions/workflows/build.yml"><img alt="Build" src="https://github.com/Hodlmeister/hodlmeister/actions/workflows/build.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue"></a>
  <a href="DONATE.md"><img alt="Donate" src="https://img.shields.io/badge/donate-Bitcoin%20%C2%B7%20Ethereum-f7931a?logo=bitcoin&logoColor=white"></a>
</p>

[![Hodlmeister with example data](docs/public/screenshots/home-dark.webp)](https://hodlmeister.github.io/hodlmeister/demo/)

- **Bitcoin:** value, profit and loss, cost basis and break-even, the BTC chart with every one of your trades,
  bull and bear phases, per-exchange and per-year tables, and a forecast at any price you pick.
- **Altcoins:** a card per coin, allocation, an "altcoin season" forecast and the whole market's history.
- **Home:** your whole portfolio over a 3D particle scene, plus the live Bitcoin network from mempool.space.
- **Your ledger, your files:** plain SQL files in `data/`, filled by hand or by an import script an AI
  assistant writes for your exchange.
- Any common currency, light and dark theme, works on a phone. Docker image for Synology, QNAP, Unraid,
  TrueNAS and Raspberry Pi.

> This is a personal tool, not financial or tax advice. The numbers are only as good as your ledger.

## Quick start

Needs [Node.js](https://nodejs.org) 22+.

```
git clone https://github.com/Hodlmeister/hodlmeister.git
cd hodlmeister
npm install
npm run dev        # http://localhost:5173
```

It starts with **made-up example trades** and a banner saying so. To use your own data, put your currency in
`data/config.json` and your trades in `data/btc_ledger.sql` (+ optionally `data/altcoin_ledger.sql`), run
`npm run check` and restart. Step by step: [Quick start](https://hodlmeister.github.io/hodlmeister/quick-start).

For an always-on copy on a NAS or home server, use the Docker image: [docs/DEPLOY.md](docs/DEPLOY.md).

> **The app has no login.** Whoever can open it can read your ledger. Never expose it to the internet.

## Documentation

The full guide is at **https://hodlmeister.github.io/hodlmeister/**. The reference pages are also here in the
repository:

| | |
|---|---|
| [docs/LEDGER_FORMAT.md](docs/LEDGER_FORMAT.md) | The data files: columns, sides, fees, currencies, extra coins |
| [docs/PROMPTS.md](docs/PROMPTS.md) | Prompts for AI assistants to write import scripts for your exchange |
| [docs/DEPLOY.md](docs/DEPLOY.md) | Running it on your PC, with Docker, on Synology / QNAP |
| [AGENTS.md](AGENTS.md) | Notes for AI coding assistants working in this repository |

How the numbers are calculated and what goes over the network:
[How it works](https://hodlmeister.github.io/hodlmeister/how-it-works).

## Development

```
npm run dev        # dev server; first bundles data/ (npm run data)
npm run check      # validate the ledgers, exit code 1 on problems
npm run build      # type-check + static build in dist/
npm run preview    # serve dist/
npm run market     # refresh public/market-history.json now
LEDGER=example npm run dev    # show the example data even if yours exists
npm run docs:dev   # the documentation site (first: npm install --prefix docs)
```

```
data/                     your ledgers (git-ignored) and the *.example.* files
scripts/build-data.mjs    data/ -> src/generated/ledger.json, plus the checks
scripts/market-history.mjs   CoinMarketCap + DefiLlama -> public/market-history.json
src/lib/ledgerParse.mjs   parser for the data files, shared by Node and the browser
src/lib/loadLedger.ts     runtime loading of data/ on a server (Docker)
src/lib/portfolio.ts      positions, average cost, daily holdings
src/lib/prices.ts         live and historical prices, caching
src/lib/config.ts         currency and locale
src/components/, src/home/   views
docs/                     the documentation site (VitePress); its own package.json
```

Vite, React, TypeScript, [TradingView Lightweight Charts](https://www.tradingview.com/lightweight-charts/),
three.js.

## Support

If Hodlmeister is useful to you, see [DONATE.md](DONATE.md).

## License

[MIT](LICENSE). Charts by TradingView Lightweight Charts (Apache 2.0).
