// Bundles the files in data/ into src/generated/ledger.json and prints a self-check:
//   btc_ledger.sql (+ optional altcoin_ledger.sql, config.json, coins.json)
// Runs automatically before `npm run dev` / `npm run build`. A server can still override the bundled data at
// runtime by serving the same files in data/ (see src/lib/loadLedger.ts), e.g. the Docker image on a NAS.
// Your own files win; without them, or with LEDGER=example, the *.example.* files are used.
//
//   npm run data                  bundle + self-check
//   npm run check                 self-check only, exit code 1 on any problem (for import scripts)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCoins, parseConfig, parseInsert, toTrades } from '../src/lib/ledgerParse.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const checkOnly = process.argv.includes('--check');

const forceExample = process.env.LEDGER === 'example';
const own = join(root, 'data', 'btc_ledger.sql');
const useExample = forceExample || !existsSync(own);
/** data/<name> (yours) or data/<name with .example> (the sample), or null when neither exists. */
const pick = (name) => {
  const ext = name.slice(name.lastIndexOf('.'));
  const file = join(root, 'data', useExample ? name.replace(ext, `.example${ext}`) : name);
  return existsSync(file) ? file : null;
};
const read = (path) => readFileSync(path, 'utf8');
const rel = (path) => path.slice(root.length + 1).replace(/\\/g, '/');

const btcFile = pick('btc_ledger.sql');
if (!btcFile) throw new Error('data/btc_ledger.sql not found (and no data/btc_ledger.example.sql to fall back to)');
const altFile = pick('altcoin_ledger.sql');
const configFile = pick('config.json');
const coinsFile = pick('coins.json');
if (useExample) console.log('! using EXAMPLE data (data/*.example.*) - put your own data/btc_ledger.sql next to it');

const problems = [];
const warn = (msg) => { problems.push(msg); console.warn('! ' + msg); };

const config = parseConfig(configFile ? JSON.parse(read(configFile)) : {});
if (!configFile) console.log('  no data/config.json: amounts are read as USD');
const coins = coinsFile ? parseCoins(JSON.parse(read(coinsFile))) : {};
const trades = toTrades(read(btcFile), altFile ? read(altFile) : null);
console.log(`files: ${[btcFile, altFile, configFile, coinsFile].filter(Boolean).map(rel).join(', ')} · currency ${config.currency}`);

// ---- checks for every row (same rules as docs/LEDGER_FORMAT.md)
const PRICED = new Set(['buy', 'sell']);
const seen = new Set();
for (const t of trades) {
  const at = `${t.asset} ${t.date} ${t.side}`;
  if (t.date > new Date().toISOString().slice(0, 10)) warn(`${at}: date is in the future`);
  if (t.date < '2009-01-03') warn(`${at}: date is before Bitcoin existed`);
  if (t.amount === 0) warn(`${at}: amount is 0`);
  const inSide = t.side === 'buy' || t.side === 'income' || t.side === 'unrecorded_buy';
  if (inSide && t.amount < 0) warn(`${at}: amount must be positive (coins in)`);
  if (!inSide && t.amount > 0) warn(`${at}: amount must be negative (coins out)`);
  if (PRICED.has(t.side)) {
    if (t.priceFiat == null || t.totalFiat == null) warn(`${at}: buy and sell rows need price and total`);
    else {
      if (t.priceFiat <= 0 || t.totalFiat < 0) warn(`${at}: price must be > 0 and total >= 0`);
      const diff = Math.abs(Math.abs(t.amount) * t.priceFiat - t.totalFiat);
      if (diff > Math.max(0.01, t.totalFiat * 0.005)) warn(`${at}: amount x price = ${(Math.abs(t.amount) * t.priceFiat).toFixed(2)}, but total = ${t.totalFiat} (off by more than 0.5 %)`);
    }
  } else if (t.priceFiat != null || t.totalFiat != null) warn(`${at}: ${t.side} rows have price and total NULL`);
  const key = JSON.stringify([t.date, t.asset, t.side, t.amount, t.totalFiat, t.exchange]);
  if (seen.has(key)) warn(`${at}: the same row twice (date, asset, side, amount, total, exchange): a duplicate? Merge real same-day trades into one row`);
  seen.add(key);
}
// ---- holdings never below zero
const held = {}, running = {};
for (const t of trades) {
  held[t.asset] = (held[t.asset] ?? 0) + t.amount;
  running[t.asset] = (running[t.asset] ?? 0) + t.amount;
  // reported once per dip: the running balance restarts at zero so one missing buy isn't reported on every later row
  if (running[t.asset] < -1e-8) { warn(`${t.asset} ${t.date}: holdings fall below zero (${running[t.asset].toFixed(8)}): a buy is missing or an amount sign is wrong`); running[t.asset] = 0; }
}
// ---- coins without a price source
const defaults = JSON.parse(read(join(root, 'src', 'lib', 'coins.default.json')));
const known = new Set([...Object.keys(defaults), ...Object.keys(coins)]);
const unknown = [...new Set(trades.map((t) => t.asset))].filter((a) => !known.has(a));
if (unknown.length) warn(`no price source for ${unknown.join(', ')}: add ${unknown.length > 1 ? 'them' : 'it'} to data/coins.json`);

// ---- summary per asset and side
const bySide = {};
for (const t of trades) {
  const s = ((bySide[t.asset] ??= {})[t.side] ??= { rows: 0, amount: 0, total: 0 });
  s.rows++; s.amount += t.amount; s.total += t.totalFiat ?? 0;
}
console.log(`asset side            rows         amount   total ${config.currency}`);
for (const [asset, sides] of Object.entries(bySide)) {
  for (const [side, s] of Object.entries(sides)) {
    console.log(`${asset.padEnd(5)} ${side.padEnd(15)} ${String(s.rows).padStart(4)} ${s.amount.toFixed(8).padStart(18)} ${s.total.toFixed(2).padStart(13)}`);
  }
  console.log(`${asset.padEnd(5)} held                 ${held[asset].toFixed(8).padStart(18)}`);
}
console.log(problems.length ? `${problems.length} problem(s) found` : 'all checks passed');

if (checkOnly) process.exit(problems.length ? 1 : 0);

const out = join(root, 'src', 'generated', 'ledger.json');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ generatedAt: new Date().toISOString(), example: useExample, configFound: Boolean(configFile), config, coins, trades }, null, 1));
console.log(`wrote ${rel(out)} (${trades.length} trades)`);
