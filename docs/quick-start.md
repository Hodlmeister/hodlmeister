# Quick start

Three steps: run it with the example data, add your own data, then (optionally) move it to your NAS.

## 1. Run it with the example data

You need [Node.js](https://nodejs.org) 22 or newer and git. (No git? Download the repository as a ZIP from
GitHub and unpack it.)

```sh
git clone https://github.com/Hodlmeister/hodlmeister.git
cd hodlmeister
npm install
npm run dev
```

Open <http://localhost:5173>. You see made-up example trades and a banner saying so. Click through Home,
Bitcoin and Altcoins to see what you will get.

::: tip Only have Docker?
`docker run --rm -p 8090:8080 ghcr.io/hodlmeister/hodlmeister:latest` and open <http://localhost:8090>. It
shows the same example data. To use your own, follow [Docker & NAS](./deploy#docker-on-a-nas-or-home-server).
:::

## 2. Add your own data

Everything you own goes into the `data/` folder. It is git-ignored, so `git pull` never touches it and it is
never published.

**a. Your currency.** Copy `data/config.example.json` to `data/config.json` and set the currency your
amounts are in:

```json
{ "currency": "EUR", "locale": "de-DE" }
```

**b. Your Bitcoin trades.** Create `data/btc_ledger.sql`. One row per buy, sell, reward or fee:

```sql
INSERT INTO btc_trades (trade_date, side, btc, price, total, exchange, note) VALUES
('2024-01-07', 'buy',  0.00910560, 43929.02, 400.00, 'Coinbase', ''),
('2024-02-10', 'fee', -0.00002500, NULL, NULL, 'Coinbase', 'withdrawal to own wallet');
```

Write it by hand from `data/btc_ledger.example.sql`, or let an AI assistant write an import script for your
exchange with the [prompts](./import-with-ai). The full rules are in the [Ledger format](./ledger-format).

**c. Your altcoins (optional).** The same in `data/altcoin_ledger.sql`, with an `asset` column. Coins
outside the top 20 need one line in `data/coins.json`.

**d. Check it.**

```sh
npm run check
```

It lists every problem (a wrong side, a missing price, a likely duplicate) and ends with `all checks passed`.

**e. Restart** `npm run dev` (Ctrl+C, then `npm run dev` again). The banner is gone and you see your
portfolio.

## 3. Keep it running

`npm run dev` is fine for a look now and then. For an always-on copy you can open from any device at home:

- **On a NAS or home server:** the Docker image, see [Docker & NAS](./deploy).
- **On your PC:** `npm run build`, then serve the `dist/` folder with any static web server.

::: warning Never expose it to the internet
Hodlmeister has no login. Anyone who can open the page can download your ledger. Keep it on your home
network and use a VPN (Tailscale, WireGuard, your NAS's VPN) to reach it from outside.
:::

## Next

- [Your data](./your-data): what is stored where, and how to keep it up to date.
- [Import with AI](./import-with-ai): get your exchange history into the ledger without typing it.
- [FAQ](./faq): common questions and problems.
