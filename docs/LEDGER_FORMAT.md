# Ledger format

Hodlmeister reads everything from the `data/` folder. This page is the complete specification. Import
scripts (your own, or ones an AI writes for you from [PROMPTS.md](PROMPTS.md)) must produce exactly this.

| File | Required | What |
|---|---|---|
| `data/btc_ledger.sql` | yes | Bitcoin trades |
| `data/altcoin_ledger.sql` | no | Trades of all other coins |
| `data/config.json` | recommended | The currency your amounts are in (default: USD), number format |
| `data/coins.json` | no | Price sources for coins the app doesn't know yet |

Your files are git-ignored. Without `data/btc_ledger.sql` the app shows the `*.example.*` files and a banner
saying so.

**Acceptance test:** `npm run check` validates all files and exits with code 0 when everything is fine, 1
otherwise, listing every problem. Run it after every import.

## config.json

```json
{
  "currency": "EUR",
  "locale": "de-DE"
}
```

- `currency`: the fiat currency of every `price` and `total` in your ledgers. One of USD, EUR, GBP, CHF,
  CZK, PLN, HUF, SEK, NOK, DKK, TRY, CAD, AUD, NZD, JPY, CNY, HKD, SGD, KRW, INR, IDR, THB, PHP, MYR,
  MXN, BRL, ZAR, ILS. Default: USD.
- `locale` (optional): how numbers and dates are written, e.g. `en-US`, `en-GB`, `de-DE`, `cs-CZ`.
  Default: the browser's language.

One ledger has one currency. If you bought in several currencies, convert each trade to your main
currency at that day's exchange rate when you import it. The ECB rates from
`https://api.frankfurter.dev/v1/<YYYY-MM-DD>?base=EUR&symbols=USD` are the same ones the app uses.

Coin prices are always shown in USD, converted at each trade day's ECB rate. Money (cost, value,
profit) is shown in your currency.

## btc_ledger.sql

```sql
INSERT INTO btc_trades (trade_date, side, btc, price, total, exchange, note) VALUES
('2024-01-07', 'buy',  0.00910560, 43929.02, 400.00, 'Coinbase', ''),
('2024-02-10', 'fee', -0.00002500, NULL, NULL, 'Coinbase', 'withdrawal to own wallet'),
('2025-03-10', 'sell', -0.01500000, 78595.86, 1178.94, 'Kraken', 'paid for a holiday'),
('2019-11-03', 'income', 0.00250000, NULL, NULL, 'Coinbase', 'referral bonus');
```

## altcoin_ledger.sql

The same, with an `asset` column and `amount` instead of `btc`:

```sql
INSERT INTO altcoin_trades (trade_date, asset, side, amount, price, total, exchange, note) VALUES
('2021-02-21', 'LINK', 'buy', 4.40011700, 34.09, 150.00, 'Binance', ''),
('2021-03-01', 'LINK', 'income', 1.25000000, NULL, NULL, 'Binance', 'staking reward');
```

Do not put BTC rows in the altcoin ledger.

## Columns

| Column | Type | Rule |
|---|---|---|
| `trade_date` | `'YYYY-MM-DD'` | The day of the trade, in your local time zone. Not in the future. |
| `asset` | `'ETH'` | Altcoins only. Coin symbol in upper case, as in the coin list (below). |
| `side` | text | One of `buy`, `sell`, `income`, `unrecorded_buy`, `fee` (below). |
| `btc` / `amount` | number | **Signed**: positive = coins in, negative = coins out. Up to 8 decimals. |
| `price` | number or `NULL` | Price of one coin in your currency. `buy` / `sell` only, else `NULL`. |
| `total` | number or `NULL` | What a `buy` cost or a `sell` brought in, in your currency, **fees included** (below). `buy` / `sell` only, else `NULL`. |
| `exchange` | text | Where it happened: `'Kraken'`, `'Ledger wallet'`... Used by the per-exchange table. Use one spelling. |
| `note` | text | Anything, or `''`. |

## Sides

| side | amount | price, total | Meaning |
|---|---|---|---|
| `buy` | + | required | You paid money for coins. |
| `sell` | − | required | You sold coins for money. |
| `income` | + | `NULL` | Coins for free: staking, interest, airdrop, referral bonus, salary in crypto. They enter at zero cost. |
| `unrecorded_buy` | + | `NULL` | Coins you own but whose cost you don't know (an old wallet). Zero cost. |
| `fee` | − | `NULL` | Coins lost to network or withdrawal fees. They lower your holdings and cost basis but are not trades. |

Swaps between coins (ETH → SOL) are two rows: a `sell` of ETH and a `buy` of SOL, both valued at the
market price of that day in your currency. If you swap into or out of BTC, the BTC side goes into
`btc_ledger.sql`.

Transfers between your own exchanges and wallets are **not** rows: the app counts everything you own,
wherever it is. Only the network fee of a transfer is booked, as a `fee` row.

## Fees

- **Trading fees** are part of `total`: a buy's `total` is everything you paid (coins' cost + fee), a sell's
  `total` is what you actually received (proceeds − fee).
- `price` is then `total ÷ |amount|`, the effective price. `npm run check` reports a row where
  `|amount| × price` differs from `total` by more than 0.5 %.
- A fee paid **in coins** (network or withdrawal fee) is its own `fee` row with a negative amount.

## SQL details

- One `INSERT INTO btc_trades (...) VALUES` statement per file, rows separated by commas, ending with `;`.
- The column list may be in any order, but all columns above must be present.
- Text in single quotes; a quote inside text is doubled: `'Bob''s wallet'`.
- Numbers use a dot as decimal separator and no thousands separator: `43929.02`.
- `NULL` without quotes.
- Anything before the `INSERT` (comments, `CREATE TABLE`) and after the `;` is ignored. You can therefore load
  the same file into SQLite, MySQL or PostgreSQL.
- Rows may be in any order; the app sorts them by date.
- Several trades of one coin on one day may be one row (summed amount and total), or several rows. Two
  identical rows are reported by `npm run check` as a likely duplicate: merge them into one.
- Older ledgers with the columns `price_czk` / `total_czk` are still read.

## coins.json

The app knows BTC and the 20 largest altcoins: ETH, BNB, XRP, SOL, TRX, ZEC, HYPE, LEO, DOGE, LINK, WBT,
XMR, ADA, XLM, NEAR, BCH, BTW, CC, LTC, AVAX (`src/lib/coins.default.json`). For any other coin, add it here:

```json
{
  "HBAR": { "name": "Hedera", "gecko": "hedera-hashgraph", "binance": ["HBARUSDT"] },
  "POL": { "name": "Polygon (POL)", "gecko": "polygon-ecosystem-token", "binance": ["MATICUSDT", "POLUSDT"] }
}
```

- `gecko`: the CoinGecko id, the last part of the coin's URL `coingecko.com/en/coins/<id>`. Used for live prices.
- `binance`: Binance USDT pairs for the daily price history, oldest first (a renamed coin has two). `[]` if
  Binance doesn't list the coin; the app then uses your own trade prices for past days.
- An entry with the symbol of a known coin replaces the default.

Without an entry, the app tries `<SYMBOL>USDT` on Binance, has no live price, and shows a banner.

## Checklist for an import script

1. Read the exchange export (CSV, JSON or API) **locally**. Never send it to an online service.
2. Map every record to a side; skip deposits/withdrawals of fiat and transfers between your own wallets.
3. Merge partial fills of one order into one trade.
4. Convert amounts to your currency at the trade day's rate if the exchange used another one.
5. Merge new rows with the existing file without duplicates: running the script twice must change nothing.
6. Back up the old file, write the new one, run `npm run check`.
