// Runtime data loading for a deployed build (e.g. the Docker image on a NAS).
// The image itself only carries the example ledger. If the server also serves data/btc_ledger.sql
// (and optionally data/altcoin_ledger.sql, data/config.json and data/coins.json) next to index.html,
// those replace the bundled data before the first render. In `npm run dev` this is skipped:
// scripts/build-data.mjs already bundles the files in data/.
import { parseCoins, parseConfig, toTrades } from './ledgerParse.mjs';
import { setConfig } from './config';
import { LEDGER_SOURCE, TRADES, setCoins, setLedger } from './portfolio';

/** The file's text, or null when the server doesn't have it (404, or an index.html fallback page). */
async function fetchText(name: string): Promise<{ text: string; modified: string } | null> {
  const res = await fetch(`data/${name}`, { cache: 'no-cache' });
  if (!res.ok || (res.headers.get('content-type') ?? '').includes('text/html')) return null;
  const text = await res.text();
  if (/^\s*<(!doctype|html)/i.test(text)) return null;
  const lm = res.headers.get('last-modified');
  return { text, modified: lm ? new Date(lm).toISOString() : '' };
}

export async function loadServerLedger(): Promise<void> {
  if (import.meta.env.DEV) return;
  let btc: Awaited<ReturnType<typeof fetchText>>;
  try {
    btc = await fetchText('btc_ledger.sql');
  } catch {
    return; // offline or blocked: keep the bundled data
  }
  if (!btc) return;
  let file = 'btc_ledger.sql';
  try {
    const [alt, config, coins] = await Promise.all(
      ['altcoin_ledger.sql', 'config.json', 'coins.json'].map((n) => fetchText(n).catch(() => null)),
    );
    file = alt ? 'btc_ledger.sql or data/altcoin_ledger.sql' : 'btc_ledger.sql';
    const trades = toTrades(btc.text, alt?.text ?? null);
    file = 'config.json';
    const cfg = parseConfig(config ? JSON.parse(config.text) : {});
    file = 'coins.json';
    const extra = coins ? parseCoins(JSON.parse(coins.text)) : {};
    const updatedAt = [btc.modified, alt?.modified ?? ''].sort().at(-1) ?? '';
    setConfig(cfg);
    setLedger(trades, { kind: 'server', updatedAt, example: false, noConfig: !config });
    setCoins(extra);
  } catch (e) {
    // A file is there but unreadable: say so instead of silently showing the example data.
    setLedger(TRADES, {
      ...LEDGER_SOURCE,
      error: `data/${file} could not be read (${e instanceof Error ? e.message : String(e)}), so the bundled example data is shown.`,
    });
  }
}
