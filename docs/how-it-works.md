# How it works

Hodlmeister is a **static web page**. There is no backend, no database and no account. Everything is
computed in your browser from two things: your ledger files and public price data.

```text
 your files (data/)                                     public price data
 ─────────────────────                                  ──────────────────────────────
 btc_ledger.sql       ─┐                            ┌── CoinGecko    live prices
 altcoin_ledger.sql   ─┤                            ├── Binance      daily history
 config.json          ─┼──▶   your browser   ◀──────┼── Frankfurter  ECB exchange rates
 coins.json           ─┘    computes every number   └── mempool.space Bitcoin network
                            and every chart
         the ledger stays here           only coin symbols and dates are sent
```

## Where the ledger comes from

There are two ways the page gets your files, depending on how you run it:

| You run it with | The ledger is read | To update it |
|---|---|---|
| `npm run dev` on your PC | at start: `scripts/build-data.mjs` checks `data/` and bundles it into the page | restart `npm run dev` |
| The Docker image (NAS, home server) | at every page load: the browser fetches `data/*.sql` from the same server | replace the file, reload the page |

Both use the same parser (`src/lib/ledgerParse.mjs`). Without your own `data/btc_ledger.sql`, the app shows
the bundled **example data** and a banner saying so. If a file is there but can't be read, a banner says which
file and why, and the example data is shown instead of silently wrong numbers.

## What goes over the network

The app never sends your ledger anywhere. Your browser fetches public data directly from these services;
the requests contain only coin symbols and dates.

| Data | Source | When |
|---|---|---|
| Live prices | [CoinGecko](https://www.coingecko.com/) | every minute while the page is open |
| Daily price history | [Binance](https://www.binance.com/) public market data (`*USDT` daily closes) | cached in your browser for 6 hours |
| Exchange rates | [Frankfurter](https://frankfurter.dev/) (European Central Bank rates) | with the price history |
| Bitcoin network | [mempool.space](https://mempool.space/) | only while the Home tab is open |
| Market history (market cap, dominance) | CoinMarketCap and DefiLlama | **at build time**, stored in `public/market-history.json` |

If a source can't be reached (offline, ad blocker, rate limit), the app falls back: the last daily close
instead of a live price, or your own last trade price instead of the history. A banner tells you, and it
recovers by itself.

## How the numbers are calculated

- **Average-cost method.** A sell removes (current average cost × coins sold) from the cost basis.
  Realized P/L = proceeds − that amount. Income (staking, rewards) and unrecorded coins enter at zero cost.
- **All-time result** = value today + all sell proceeds − all buy costs (= realized + unrealized).
- **Break-even** = cost basis ÷ coins held: the price at which selling everything would leave you at zero.
- **Net invested** (value chart) = cumulative buys − sell proceeds. It goes negative once more money has come
  out than went in.
- **Currencies.** Money is shown in your ledger currency, coin prices in USD. A trade's price converts to
  USD at its own day's ECB rate, so your average buy price reads like the exchange showed it. Break-even
  converts at today's rate, so a price above it always means a profit in your currency.
- **Crypto-funded altcoin buys** (a swap from one coin to another) are valued at the market price of the day,
  so swaps between coins don't count as new money.
- **Fees.** Trading fees are part of each trade's total. Network and withdrawal fees paid in coins are their
  own rows: they lower your holdings and cost basis.

## Bull and bear phases

The phases on the charts and in the per-year table come from Bitcoin's market cap. A **cycle top** is an
all-time high that holds for a year or is followed by a 40 % fall. The **bear phase** lasts from that top
until the lowest point before the next top; the rest is **bull**.

## The forecasts

- **Bitcoin forecast:** what a planned order (an amount of money) would be worth at today's price, at the
  last all-time high, or at a price you enter.
- **Altcoin season:** every altcoin is multiplied by the same factor as the altcoin market cap without
  stablecoins (all of crypto minus BTC, minus the stablecoin supply). Single coins can do much better or
  much worse than the market. It is a scenario, not a prediction.

## What's inside

Vite, React and TypeScript; charts by [TradingView Lightweight Charts](https://www.tradingview.com/lightweight-charts/);
the 3D scene with three.js. The Docker image is nginx serving the built page, running as an unprivileged
user. The code layout is in the [README](https://github.com/Hodlmeister/hodlmeister#development).
