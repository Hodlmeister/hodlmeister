# Hodlmeister

A self-hosted dashboard for your Bitcoin and altcoin portfolio, computed from your own trade ledger. It runs
on your PC or your NAS. Your data never leaves your machine: no account, no cloud, no tracking.

- **Bitcoin:** total value, profit and loss, cost basis and break-even, the BTC/USD chart with every one of your
  trades, value vs. money invested, a per-exchange table, a per-year table with the market's bull and bear phases,
  and a forecast of what an order would be worth at today's price, at the last all-time high, or at any price you pick.
- **Altcoins:** a card per coin, allocation, an "altcoin season" forecast, the whole crypto market's history
  (market cap, BTC dominance, cycles) and your altcoin ledger.
- **Home:** your whole portfolio over a 3D particle scene, plus the live Bitcoin network from
  [mempool.space](https://mempool.space/): blocks, fees, mempool, difficulty, halving.
- Any common currency (USD, EUR, GBP, CHF, CZK, PLN, ...), light and dark theme, works on a phone.

> This is a personal tool, not financial or tax advice. The numbers are only as good as your ledger.

## Quick start

Needs [Node.js](https://nodejs.org) 22+.

```
git clone https://github.com/Hodlmeister/hodlmeister.git
cd hodlmeister
npm install
npm run dev        # http://localhost:5173
```

It starts with **made-up example trades** and a banner saying so. To use your own data:

1. `data/config.json`: your currency. Copy `data/config.example.json`.
2. `data/btc_ledger.sql` (+ optionally `data/altcoin_ledger.sql`): your trades. Write them by hand from the
   example files, or have an AI assistant write an import script for your exchange with the
   [prompts](docs/PROMPTS.md).
3. `npm run check` validates everything. Restart `npm run dev`.

For an always-on copy on a NAS or home server, use the Docker image: [docs/DEPLOY.md](docs/DEPLOY.md).

## Documentation

| | |
|---|---|
| [docs/LEDGER_FORMAT.md](docs/LEDGER_FORMAT.md) | The data files: columns, sides, fees, currencies, extra coins |
| [docs/PROMPTS.md](docs/PROMPTS.md) | Prompts for AI assistants to write import scripts for your exchange |
| [docs/DEPLOY.md](docs/DEPLOY.md) | Running it on your PC, with Docker, on Synology / QNAP |
| [AGENTS.md](AGENTS.md) | Notes for AI coding assistants working in this repository |

## Your data and privacy

- Your ledgers live in `data/`, which is git-ignored (only the `*.example.*` files are in the repository) and
  never goes into the Docker image.
- The app sends no ledger data anywhere. Your browser fetches public prices: live prices from CoinGecko,
  daily history from Binance's public market data, ECB exchange rates from Frankfurter, and Bitcoin network data
  from mempool.space (only while Home is open). These requests contain only coin symbols and dates. Prices
  are cached in your browser.
- At build time, `npm run data` downloads the whole market's history from CoinMarketCap and DefiLlama into
  `public/market-history.json`.
- **The app has no login.** Whoever can open it can read your ledger. Never expose it to the internet; see
  [DEPLOY.md](docs/DEPLOY.md#docker-on-a-nas-or-home-server).

## How the numbers are calculated

- **Average-cost method.** A sell removes (current average cost × coins sold) from the cost basis.
  Realized P/L = proceeds − that amount. Income and unrecorded coins enter at zero cost.
- **All-time result** = value today + all sell proceeds − all buy costs (= realized + unrealized).
- **Currencies.** Money is shown in your ledger currency, coin prices in USD. A trade's price converts to
  USD at its own day's ECB rate, so your average buy price reads like the exchange showed it. Break-even
  (cost basis ÷ coins held) converts at today's rate, so a price above it always means a profit in your currency.
- **Net invested** (value chart) = cumulative buys − sell proceeds. It goes negative once more money has come
  out than went in.
- **Crypto-funded altcoin buys** are valued at the market price of the day, so swaps between coins don't
  count as new money.
- **Prices:** live from CoinGecko (every minute). Daily history from Binance `*USDT` closes × ECB rates,
  cached for 6 h. If a source fails, the app falls back to your own last trade price.
- **Bull / bear phases:** from BTC's market cap. A cycle top is an all-time high that holds for a year or is
  followed by a 40 % fall; the bear phase lasts until the lowest point before the next top.

## Development

```
npm run dev        # dev server; first bundles data/ (npm run data)
npm run check      # validate the ledgers, exit code 1 on problems
npm run build      # type-check + static build in dist/
npm run preview    # serve dist/
npm run market     # refresh public/market-history.json now
LEDGER=example npm run dev    # show the example data even if yours exists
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
```

Vite, React, TypeScript, [TradingView Lightweight Charts](https://www.tradingview.com/lightweight-charts/),
three.js.

## Support

If Hodlmeister is useful to you, see [DONATE.md](DONATE.md).

## License

[MIT](LICENSE). Charts by TradingView Lightweight Charts (Apache 2.0).
