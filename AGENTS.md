# Notes for AI coding assistants

Hodlmeister is a static Vite + React + TypeScript app that shows a crypto portfolio computed from the user's
own trade ledgers in `data/`. No backend.

## When the user asks for an import script

- The output format is specified in `docs/LEDGER_FORMAT.md`. Follow it exactly; do not invent columns or
  sides. Acceptance test: `npm run check` (exit 0).
- Put personal scripts in `scripts/local/` (git-ignored). Keys go in git-ignored env files there.
- Do not read, print or upload the user's real files in `data/` (`*.sql`, `config.json`, `coins.json`) or their
  exchange exports unless they explicitly ask you to. Work from the anonymized sample rows they give you;
  they run the script on the real data.
- Scripts must be idempotent, dry-run by default, back up before writing (`data/backup/<timestamp>/`), and
  never modify existing ledger rows unless the user asks for it.
- Parse existing ledgers with `src/lib/ledgerParse.mjs` (`parseInsert`, `toTrades`) instead of writing a new
  SQL parser.
- Use only official exchange APIs with read-only keys.

## When changing the app

- `npm run dev` (http://localhost:5173), `npm run build` (type-check + build), `npm run check`.
- Data flow: `data/*` → `scripts/build-data.mjs` → `src/generated/ledger.json` (bundled), or at runtime
  `src/lib/loadLedger.ts` fetches `data/*` from the server (Docker). Both use `src/lib/ledgerParse.mjs`.
- Money is in the ledger currency (`CONFIG.currency`, `src/lib/config.ts`), coin prices in USD. Format money
  with `fmtFiat` & co. from `src/lib/format.ts`, never with a hard-coded currency or locale.
- Default coins: `src/lib/coins.default.json`. User additions: `data/coins.json`.
- The app must never send ledger contents anywhere. External requests contain only coin symbols and dates.
- UI text is English.

## When changing the documentation

- The site is VitePress in `docs/` with its own `package.json` (`npm run docs:dev`, `npm run docs:build`),
  published to GitHub Pages by `.github/workflows/docs.yml` together with a demo of the app under `/demo/`.
- `docs/LEDGER_FORMAT.md`, `docs/PROMPTS.md` and `docs/DEPLOY.md` keep their file names (prompts and the
  README point to them) and must read well on GitHub too: plain Markdown, no VitePress-only syntax, links
  between them by file name. The site maps them to `/ledger-format`, `/import-with-ai`, `/deploy`.
- Screenshots in `docs/public/screenshots/` show the example data only, never a real ledger.
