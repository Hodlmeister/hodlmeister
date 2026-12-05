# Prompts for your import scripts

Every exchange exports data differently, and the formats change, so no single import script works for everyone.
What does work is a script written for **your** exchange, by an AI coding assistant (Claude Code, Codex,
Cursor, Copilot...), from one of the prompts below. The assistant writes the script and you run it on your
own machine, against your own files.

## Before you start

- **Privacy.** A cloud AI sees everything you paste or let it read. Give it the **header line and 3–5 rows**
  of your export with the amounts and IDs changed. That is enough to write the parser. Then run the script on
  the real file yourself. Do not let the assistant open your real export or ledger. Never give it API keys
  with trading or withdrawal rights.
- **Where the script lives.** Put it in `scripts/local/`: that folder is git-ignored, like your data.
- **Run the assistant in the Hodlmeister folder.** The repository contains `AGENTS.md` and
  [`docs/LEDGER_FORMAT.md`](LEDGER_FORMAT.md), so the assistant knows the target format. If your assistant
  can't read files, paste LEDGER_FORMAT.md into the chat along with the prompt.
- **The acceptance test** is always `npm run check`. The prompts tell the assistant to use it.
- Replace everything in `<ANGLE BRACKETS>`.

## 1. Import an exchange's CSV export

The most common case: the exchange lets you download your transaction history as CSV (or XLSX).

```text
Write a Node.js script scripts/local/import-<exchange>.mjs (no dependencies beyond Node 22) that imports
my <EXCHANGE NAME> transaction export into the Hodlmeister ledgers. Read docs/LEDGER_FORMAT.md first and follow
it exactly; it is the specification of the output.

Input: a CSV file passed as the first argument. My ledger currency (data/config.json) is <CURRENCY>.
Here are the header and a few anonymized rows of the export:

<PASTE HEADER + 3-5 ROWS>

The record types I know of in this export: <e.g. "Buy", "Sell", "Deposit", "Withdrawal", "Staking reward",
"Convert"; write "unknown" if you are not sure>.

Requirements:
- Map each record type to a ledger side (buy, sell, income, fee) or skip it (fiat deposits and withdrawals,
  transfers between my own wallets). Stop with a clear error on a record type you don't recognize, instead
  of guessing.
- Records that belong to one order (partial fills, the fee line, the fiat line) become one trade. Trading
  fees go into total; coin withdrawal fees become a separate fee row.
- If a trade was not in <CURRENCY>, convert price and total at that day's ECB rate from
  https://api.frankfurter.dev/v1/<YYYY-MM-DD>?base=<TRADE CURRENCY>&symbols=<CURRENCY> (cache the rates).
  Crypto-to-crypto trades: value both legs at the day's USD close from
  https://data-api.binance.vision/api/v3/klines (interval 1d), converted to <CURRENCY>.
- Dates in my local time zone (<e.g. Europe/Berlin>), format YYYY-MM-DD.
- BTC goes to data/btc_ledger.sql, every other coin to data/altcoin_ledger.sql. Create a file from the
  matching data/*.example.sql layout if it doesn't exist; keep existing rows untouched.
- Idempotent: running it twice adds nothing. Identify rows already in the ledger (same date, asset, side,
  amount and exchange = '<EXCHANGE NAME>'); report rows that are almost the same instead of adding them.
- Default is a dry run that prints what would be added. Only with --write: back up the current files to
  data/backup/<timestamp>/, write the new files, then run `npm run check` and print its result.
- Print a summary: rows read, rows per side added, rows skipped by type, totals per coin.
- Do not open my real data files yourself; I will run the script.
```

Then run it: `node scripts/local/import-<exchange>.mjs ~/Downloads/export.csv`, read the dry run, then add
`--write`.

## 2. Sync from an exchange API

For exchanges with an official API (Kraken, Coinbase, Binance, Bitstamp, Bitvavo, ...). Create an API key with
**read-only** permission first.

```text
Write a Node.js script scripts/local/sync-<exchange>.mjs (Node 22, no dependencies if possible) that
downloads my trade history from the official <EXCHANGE NAME> API and adds new trades to the Hodlmeister ledgers.
Read docs/LEDGER_FORMAT.md first; it is the specification of the output. My ledger currency is <CURRENCY>.

- Use the exchange's official, documented API only, with a read-only key. Read the key from environment
  variables in a git-ignored file scripts/local/<exchange>.env (use node --env-file). Never print or log the
  secret. Fail with a clear message if the key has more than read permissions, if the API can tell.
- Fetch all trades, deposits/withdrawals of coins (for withdrawal fees) and rewards (staking, earn), with
  pagination and rate-limit handling. Save the raw responses to scripts/local/cache/<exchange>/ so I can
  rerun the conversion offline (--offline).
- Same mapping rules as the format spec: one row per trade (or per coin and day, merged), trading fees in
  total, coin fees as fee rows, transfers between my own wallets not booked, non-<CURRENCY> trades converted
  at the day's ECB rate (api.frankfurter.dev).
- Only add trades newer than the last <EXCHANGE NAME> row already in the ledger, or after
  --since YYYY-MM-DD. Never change or delete existing rows. Idempotent.
- Dry run by default; --write backs up data/*.sql to data/backup/<timestamp>/, writes atomically (temp file +
  rename), runs `npm run check` and exits non-zero if it fails.
- Exit codes: 0 ok / nothing new, 1 error, 2 data check failed, 3 authentication failed.
```

## 3. Convert a spreadsheet or your own notes

```text
I keep my crypto purchases in a spreadsheet. Write a Node.js script scripts/local/import-sheet.mjs that
converts its CSV export into the Hodlmeister ledgers, following docs/LEDGER_FORMAT.md exactly.
My currency is <CURRENCY>. The columns are:

<PASTE HEADER + 3-5 ANONYMIZED ROWS>

Notes on my sheet: <e.g. "dates are DD.MM.YYYY", "decimal comma", "column 'Fee' is in EUR",
"rows without a price are gifts">.

Rebuild data/btc_ledger.sql and data/altcoin_ledger.sql from the sheet (the sheet is the source of truth),
but back up the old files first and print a diff summary (rows added/removed per coin). Then run
`npm run check`.
```

## 4. Migrate from another portfolio tracker

```text
Write a Node.js script scripts/local/import-<tracker>.mjs that converts a <TRACKER NAME, e.g. CoinTracking,
Koinly, Delta, CoinStats> export into the Hodlmeister ledgers, following docs/LEDGER_FORMAT.md exactly.
My currency is <CURRENCY>. Header and anonymized rows of the export:

<PASTE HEADER + 3-5 ROWS>

Map the tracker's transaction types to buy / sell / income / unrecorded_buy / fee, and skip internal transfers.
Where the tracker has a "cost basis unknown" or "gift received" type, use unrecorded_buy or income. List every
type you map and how, at the top of the script. Dry run by default, --write with backup, then
`npm run check`.
```

## 5. Check the ledger against an exchange

```text
Write a Node.js script scripts/local/reconcile.mjs that compares my Hodlmeister ledgers with a balance
I provide, without changing anything. Input: a small JSON file {"BTC": 0.1234, "ETH": 1.5, ...} with what I
actually hold today across all my exchanges and wallets. For every coin print ledger holdings
(sum of btc / amount), actual holdings, the difference, and the ledger rows of the last 90 days for coins that
differ. Read data/*.sql with src/lib/ledgerParse.mjs (toTrades).
```

## 6. Add a coin the app doesn't know

```text
My Hodlmeister ledger contains the coins <SYMBOLS>, and the app says it has no price source for them.
For each one, find the CoinGecko id (from https://api.coingecko.com/api/v3/search?query=<symbol>,
pick the coin with the best market cap rank and tell me if it is ambiguous) and check which Binance USDT
pairs exist (https://data-api.binance.vision/api/v3/exchangeInfo?symbol=<SYMBOL>USDT). Then add them to
data/coins.json in the format of docs/LEDGER_FORMAT.md (create the file from data/coins.example.json if
missing) and run `npm run check`.
```

## 7. Run an import automatically and copy to the NAS

```text
Make scripts/local/import-<exchange>.mjs run unattended once a day on <Windows / macOS / Linux>:
- a wrapper that runs it with --write, appends the output to data/backup/import.log, and on success copies
  data/btc_ledger.sql, data/altcoin_ledger.sql, data/config.json and data/coins.json (those that exist) to
  <NAS PATH, e.g. \\nas\docker\hodlmeister\data or /Volumes/docker/hodlmeister/data>, only when they changed,
  writing to a temp name first and renaming;
- on failure (non-zero exit), a desktop notification or <an e-mail via SMTP settings in a git-ignored env
  file>;
- the exact steps to schedule it (Task Scheduler / launchd / cron), including the working directory.
```

## Tips

- Start with the oldest exchange and import one exchange at a time; run `npm run check` after each.
- If an exchange has no export for old years, book what you know and add an `unrecorded_buy` row for the rest
  of the coins, so your holdings are right even if the cost is unknown.
- Keep the raw exports you imported in a private folder: they are your evidence if a number looks wrong later.
- Share your import script with others if you like, but never with your data in it.
