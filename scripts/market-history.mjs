// Downloads the whole crypto market's daily history (total market cap, altcoin market cap, BTC and ETH
// dominance, stablecoin supply) into public/market-history.json, for the Altcoins tab.
//
// Sources: CoinMarketCap's public chart endpoint (the one its own website draws from) and DefiLlama's
// stablecoin totals. CMC sends no CORS headers, so a browser can't call it; this script fetches it at build
// time instead. CMC's "altcoin" cap is everything but BTC, stablecoins included; the stablecoin column lets
// the app take them out where they would distort a multiple (stablecoins don't rise in a bull market). The JSON is committed,
// so a build without network (or a CMC outage) still has data: it is only as fresh as the last refresh.
//
// Runs with `npm run data` (before dev/build) and refreshes when the file is older than MAX_AGE_DAYS.
// `npm run market` (or `--force`) refreshes it now. Never fails the build: on any error it keeps the old file.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'market-history.json');
const MAX_AGE_DAYS = 3;
const FIRST = '2013-04-28'; // CoinMarketCap's first day
const CHUNK_DAYS = 2000; // the endpoint returns at most 2200 points per call
const URL = 'https://api.coinmarketcap.com/data-api/v3/global-metrics/quotes/historical';
const STABLES = 'https://stablecoins.llama.fi/stablecoincharts/all';

const force = process.argv.includes('--force');
const day = (ms) => new Date(ms).toISOString().slice(0, 10);

function current() {
  try { return JSON.parse(readFileSync(out, 'utf8')); } catch { return null; }
}

async function chunk(fromMs, toMs) {
  const q = `format=chart_altcoin&interval=1d&convertId=2781&timeStart=${Math.floor(fromMs / 1000)}&timeEnd=${Math.floor(toMs / 1000)}`;
  for (let attempt = 1; ; attempt++) {
    const r = await fetch(`${URL}?${q}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
    const j = r.ok ? await r.json() : null;
    if (j?.data?.quotes) return j.data.quotes;
    if (attempt >= 5) throw new Error(`HTTP ${r.status} ${j?.status?.error_message ?? ''}`.trim());
    await new Promise((res) => setTimeout(res, 3000 * attempt)); // "system is busy": back off and retry
  }
}

/** Day -> total stablecoin supply in USD (all pegs), from DefiLlama (tracked from late 2017). */
async function stablecoins() {
  const r = await fetch(STABLES, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`stablecoins: HTTP ${r.status}`);
  const out = new Map();
  for (const x of await r.json()) {
    const usd = Object.values(x.totalCirculatingUSD ?? {}).reduce((s, v) => s + (Number(v) || 0), 0);
    out.set(day(Number(x.date) * 1000), usd);
  }
  if (out.size < 1000) throw new Error(`stablecoins: only ${out.size} days`);
  return out;
}

/**
 * Repairs the source's glitches in place: a BTC dominance of 0 on some days (recomputed from the caps),
 * and one-day spikes of the altcoin cap that jump >40 % and fall straight back (replaced by the neighbours' mean).
 */
function clean(list) {
  let fixed = 0;
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    const fromCaps = r[1] > 0 ? +(((r[1] - r[2]) / r[1]) * 100).toFixed(2) : 0;
    if (!(r[3] > 0)) { r[3] = fromCaps; fixed++; }
    if (i === 0 || i === list.length - 1) continue;
    const [a, b] = [list[i - 1][2], list[i + 1][2]];
    const up = r[2] > a * 1.4 && r[2] > b * 1.4, down = r[2] < a / 1.4 && r[2] < b / 1.4;
    if (up || down) {
      r[2] = +((a + b) / 2).toFixed(3);
      r[3] = +(((r[1] - r[2]) / r[1]) * 100).toFixed(2);
      fixed++;
    }
  }
  if (fixed) console.log(`market history: repaired ${fixed} glitched day(s)`);
}

async function main() {
  const have = current();
  const ageDays = have?.updatedAt ? (Date.now() - Date.parse(have.updatedAt)) / 86_400_000 : Infinity;
  if (!force && ageDays < MAX_AGE_DAYS) {
    console.log(`market-history.json is ${ageDays.toFixed(1)} days old - kept (npm run market to refresh)`);
    return;
  }

  const rows = new Map();
  const end = Date.now();
  for (let from = Date.parse(FIRST + 'T00:00:00Z'); from < end; from += CHUNK_DAYS * 86_400_000) {
    const to = Math.min(end, from + (CHUNK_DAYS - 1) * 86_400_000);
    const quotes = await chunk(from, to);
    await new Promise((res) => setTimeout(res, 1500)); // be gentle: back-to-back calls get "system is busy"
    for (const q of quotes) {
      const v = q.quote?.[0];
      if (!v?.totalMarketCap) continue;
      // [day, total $B, altcoins $B, BTC dominance %, ETH dominance % (0 = not reported that day)]
      rows.set(day(Date.parse(q.timestamp)), [
        day(Date.parse(q.timestamp)),
        +(v.totalMarketCap / 1e9).toFixed(3),
        +(v.altcoinMarketCap / 1e9).toFixed(3),
        +q.btcDominance.toFixed(2),
        +(q.ethDominance ?? 0).toFixed(2),
      ]);
    }
  }
  const list = [...rows.values()].sort((a, b) => a[0].localeCompare(b[0]));
  if (list.length < 1000) throw new Error(`only ${list.length} days returned`);
  clean(list);
  // 6th column: stablecoin supply $B, carried forward over days DefiLlama skips; 0 before it starts
  const stable = await stablecoins();
  let last = 0;
  for (const r of list) {
    if (stable.has(r[0])) last = stable.get(r[0]);
    r.push(+Math.min(last / 1e9, r[2]).toFixed(3));
  }
  writeFileSync(out, JSON.stringify({
    updatedAt: new Date().toISOString(),
    source: 'CoinMarketCap global metrics (daily), stablecoins from DefiLlama',
    columns: ['day', 'totalUsdBn', 'altUsdBn', 'btcDominance', 'ethDominance', 'stablecoinsUsdBn'],
    rows: list,
  }).replace(/\],\[/g, '],\n['));
  console.log(`wrote ${out} (${list.length} days, ${list[0][0]} .. ${list.at(-1)[0]})`);
}

main().catch((e) => {
  console.warn(`! market history not refreshed (${e.message}); ${existsSync(out) ? 'keeping the existing file' : 'the Altcoins tab will have no market charts'}`);
});
