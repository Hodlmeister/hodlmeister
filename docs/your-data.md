# Your data

Everything that is yours lives in **one folder**, `data/`. The app only reads it.

| File | Required | What |
|---|---|---|
| `btc_ledger.sql` | yes | Your Bitcoin trades. Until it exists, the app shows the example data. |
| `altcoin_ledger.sql` | no | Trades of all other coins. |
| `config.json` | recommended | The currency your amounts are in (default USD), and the number format. |
| `coins.json` | no | Price sources for coins outside the top 20. |

The exact format of each file is in the [Ledger format](./ledger-format).

## Why a file, and why SQL?

A ledger is a list that only grows. A plain text file is the most durable way to keep it: you can read it,
search it, diff it, back it up anywhere and still open it in twenty years. The files are single SQL `INSERT`
statements, so you can also load them into SQLite, MySQL or PostgreSQL and query them yourself. Hodlmeister
doesn't need a database for that; it parses the file directly.

## What goes into the ledger

One row per event that changes how many coins you own or what they cost you:

| side | When |
|---|---|
| `buy` | You paid money for coins. |
| `sell` | You sold coins for money. |
| `income` | Coins for free: staking, interest, airdrops, referral bonuses, salary in crypto. |
| `unrecorded_buy` | Coins you own but whose cost you don't know (an old wallet). |
| `fee` | Coins lost to network or withdrawal fees. |

What does **not** go in: moving coins between your own exchanges and wallets (only the network fee of that
transfer is a `fee` row), and depositing or withdrawing fiat money. A swap from one coin to another is two
rows: a `sell` of one and a `buy` of the other.

## Privacy

- `data/` is git-ignored. Only the `*.example.*` files are in the repository, and your files never go into
  the Docker image.
- The app sends no ledger data anywhere. Your browser only asks public price services for coin symbols and
  dates; see [what goes over the network](./how-it-works#what-goes-over-the-network). Prices are cached in
  your browser.
- **The app has no login.** Whoever can open it can read your ledger. Never expose it to the internet. Reach
  it from outside through a VPN to your home, or put it behind a reverse proxy with a login.
- If you let an AI assistant write an import script, give it a few anonymized sample rows, not your real
  export. The [prompts](./import-with-ai#before-you-start) explain how.

## Keeping it up to date

The ledger is a plain file, so anything that writes it works:

- **By hand.** Add a row after each purchase. Run `npm run check`.
- **With an import script** for your exchange's CSV export or API, written by an AI assistant from the
  [prompts](./import-with-ai). A good script is idempotent (running it twice changes nothing), backs up the
  old file and ends with `npm run check`.
- **Automatically.** Schedule the script (Windows Task Scheduler, cron, launchd) and let it copy the result
  to the NAS share. Docker picks up the new file at the next page load.

## Backups

Your ledger is the only thing in Hodlmeister you can't download again. Keep it where your other important
files are: a backed-up folder, your NAS's snapshots, or a private git repository of its own. A good import
script also keeps a copy in `data/backup/` before every change.
