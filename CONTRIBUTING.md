# Contributing

Thanks for helping. Bug reports, ideas, fixes, docs and new default coins are all welcome.

## Before you start

- **Never put real data in an issue or a pull request:** no ledgers, exchange exports, keys, wallet
  addresses or screenshots with real amounts. Show problems with made-up rows; the example files in `data/`
  are a good start.
- For anything bigger than a small fix, open an issue first so we can agree on the approach.
- Some things are out of scope on purpose: logins and cloud sync, exchange connections inside the app, stocks
  and ETFs. Import scripts for exchanges are personal and live in `scripts/local/` (see
  [docs/PROMPTS.md](docs/PROMPTS.md)), not in the repository.

## Setup

Needs [Node.js](https://nodejs.org) 22+.

```
git clone https://github.com/Hodlmeister/hodlmeister.git
cd hodlmeister
npm install
npm run dev        # http://localhost:5173, with the example data
```

Before you open a pull request:

```
npm run check      # the ledgers parse and add up
npm run build      # type-check + build
```

The documentation site: `npm install --prefix docs`, then `npm run docs:dev`.

## Rules of the code

[AGENTS.md](AGENTS.md) is the short version, for people and AI assistants alike. The important ones:

- **The app never sends ledger contents anywhere.** External requests carry only coin symbols and dates.
- Money is in the ledger currency; format it with the helpers in `src/lib/format.ts`, never with a hard-coded
  currency or locale.
- Ledgers are parsed only by `src/lib/ledgerParse.mjs`, shared by Node and the browser.
- UI and docs are in English.
- Screenshots show the example data only.

## Adding a default coin

Add it to `src/lib/coins.default.json` with its CoinGecko id and Binance pairs, and check that the price loads
in the app. The format is in [docs/LEDGER_FORMAT.md](docs/LEDGER_FORMAT.md#coinsjson).

## Pull requests

Keep them small and about one thing, and say what changed and why. By contributing you agree that your work is
released under the [MIT license](LICENSE).
