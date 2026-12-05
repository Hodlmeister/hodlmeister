# FAQ

## General

### Is it free?

Yes. Hodlmeister is open source under the MIT license. If it is useful to you, there is a
[donation page](https://github.com/Hodlmeister/hodlmeister/blob/main/DONATE.md).

### Can I use it for my taxes?

Not directly. It uses the average-cost method and shows profit and loss for your own information. Many
countries require FIFO, holding periods or other rules. Your ledger, though, is a complete record of your
trades: you can hand it, or a tax tool's import made from it, to whoever does your taxes.

### Does it connect to my exchange?

No, and that is deliberate: no API keys in the app, no third party with your history. Instead, an AI assistant
can write you an import script for your exchange's CSV export or read-only API that you run on your own
machine. See [Import with AI](./import-with-ai).

### Does it support stocks or ETFs?

No. It is built for Bitcoin first, then altcoins. For a mixed portfolio, look at Ghostfolio or Portfolio
Performance.

### Which coins and currencies does it know?

BTC and the 20 largest altcoins out of the box. Any other coin needs one entry in `data/coins.json` with its
CoinGecko id and Binance pair; see [coins.json](./ledger-format#coinsjson). Money can be in USD, EUR, GBP, CHF,
CZK, PLN, HUF, SEK, NOK, DKK, TRY, CAD, AUD, NZD, JPY, CNY, HKD, SGD, KRW, INR, IDR, THB, PHP, MYR, MXN,
BRL, ZAR or ILS.

### I bought in several currencies. What now?

One ledger has one currency. Convert each trade to your main currency at that day's exchange rate when you
import it; the [Ledger format](./ledger-format#configjson) says which rates the app uses.

### Can several people use it?

Each instance shows one portfolio. For a second person, run a second instance (another folder, or another
container with its own data folder and port).

## Running it

### Can I put it on the internet?

Not as it is: it has no login, and anyone who can open the page can download your ledger. Keep it on your
home network. From outside, use a VPN (Tailscale, WireGuard or your NAS's VPN server), or a reverse proxy with
a login in front of it.

### Do I need to restart anything when my ledger changes?

With Docker: no, reload the page. With `npm run dev`: yes, restart it, because the data is bundled at start.

### How do I update Hodlmeister?

On your PC: `git pull`, `npm install`, restart. With Docker: `docker compose pull && docker compose up -d`.
Your `data/` folder is never touched by an update.

### The 3D scene is slow on my computer.

Turn off the background animation with the ✦ button in the top bar. The choice is remembered.

## Problems

### I still see the "Example data" banner.

The app doesn't find `data/btc_ledger.sql`. Locally: check the file name and restart `npm run dev`. In
Docker: the container must see the file as `/usr/share/nginx/html/data/btc_ledger.sql`; check the volume
path.

### "Ledger error"

A file can't be parsed. The banner says which one and where. Run `npm run check` on a copy of it to see every
problem it finds.

### "No price source for X"

The coin isn't one of the defaults. Add it to `data/coins.json` ([how](./ledger-format#coinsjson)).

### Values fall back to my trade prices / "Live prices unavailable"

CoinGecko, Binance or Frankfurter couldn't be reached: no network, an ad blocker or a rate limit. The app
keeps working with the last data it has and recovers by itself.

### The market charts on the Altcoins tab are old.

They are downloaded when the app is built. Pull a newer Docker image, or run `npm run market` locally.

More in [Docker & NAS → Troubleshooting](./deploy#troubleshooting).
