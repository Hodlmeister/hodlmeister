# What is Hodlmeister?

Hodlmeister is a dashboard for your Bitcoin and altcoin portfolio. It reads **your own trade ledger**, a plain
file with every buy, sell, reward and fee, and turns it into values, profit and loss, charts and forecasts.

It runs on your PC or on your NAS. There is no account to create, no cloud service in between and no
tracking. Your ledger never leaves your machine.

![The Bitcoin tab with example data](/screenshots/bitcoin-dark.webp){.shot}

## What it shows

**Bitcoin**
- Total value, unrealized and realized profit and loss, all-time result.
- Cost basis, average buy price and break-even price.
- The BTC/USD chart with every one of your trades, your average buy and break-even lines, and the market's
  bull and bear phases.
- Value of your stack vs. the money you put in, over time.
- A table per exchange and a table per year, each year marked with its market phase.
- A forecast: what an order would be worth at today's price, at the last all-time high, or at any price you
  pick.

**Altcoins**
- A card per coin: holdings, cost basis, price now, break-even, profit and loss, staking income.
- Allocation across all your coins.
- An "altcoin season" forecast: what your altcoins would be worth if the whole altcoin market went back to
  its all-time high (or any level you choose).
- The crypto market's history: total market cap, BTC and ETH dominance, cycles.

**Home**
- Your whole portfolio over a 3D particle scene.
- The live Bitcoin network from [mempool.space](https://mempool.space/): new blocks, fees, the mempool,
  difficulty adjustment and the next halving.

And: any common currency (USD, EUR, GBP, CHF, CZK, PLN and more), light and dark theme, and it works on a
phone.

Try it in the [live demo](https://hodlmeister.github.io/hodlmeister/demo/), which runs on made-up example
trades.

## Who it is for

- You buy and hold Bitcoin (and maybe some altcoins) on several exchanges and wallets, and want **one place**
  that shows how you are really doing.
- You don't want to give a portfolio app your exchange API keys or your whole trading history.
- You have a PC that can run Node.js, or a NAS that can run Docker.

## What it is not

- **Not tax software.** It uses the average-cost method and shows profit and loss for your information. Your
  country's tax rules may need FIFO, holding periods or other details. Use a tax tool or an advisor for that.
- **Not connected to your exchanges.** It reads a file. You fill that file by hand, or with an import script
  that an AI assistant writes for your exchange (see [Import with AI](./import-with-ai)).
- **Not a public website.** It has no login. Keep it on your home network; see
  [Docker & NAS](./deploy#docker-on-a-nas-or-home-server).
- **Not financial advice.** The forecasts are arithmetic on scenarios you choose, not predictions.

## How it compares

Hosted portfolio apps sync your exchanges for you but keep your data on their servers. Self-hosted wealth
managers such as Ghostfolio or rotki are full applications with a database and a backend. Hodlmeister is
deliberately smaller: a static page and a text file. If you can copy a file to a folder, you can run it.

Next: [How it works](./how-it-works) or straight to the [Quick start](./quick-start).
