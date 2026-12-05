# Changelog

## 1.0.0

First public release.

- Bitcoin, Altcoins and Home views computed from your own SQL ledgers.
- Any common fiat currency (`data/config.json`), coin prices in USD.
- Default price sources for BTC and the top 20 altcoins; more via `data/coins.json`.
- `npm run check` validates the ledgers.
- Docker image (nginx, amd64 + arm64) that reads your data folder at runtime.
- Documentation site with a live demo on the example data: https://hodlmeister.github.io/hodlmeister/
