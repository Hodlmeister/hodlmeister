# data/

Your files go here. Everything in this folder except the `*.example.*` files and this README is git-ignored.

| File | |
|---|---|
| `btc_ledger.sql` | required for your own data; until it exists, the app shows the examples |
| `altcoin_ledger.sql` | optional |
| `config.json` | your currency (copy `config.example.json`) |
| `coins.json` | optional, extra coins (copy `coins.example.json`) |

Format: [docs/LEDGER_FORMAT.md](../docs/LEDGER_FORMAT.md). Check: `npm run check`.
