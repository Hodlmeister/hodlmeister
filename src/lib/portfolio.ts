import ledger from '../generated/ledger.json';
import defaultCoins from './coins.default.json';
import { type AppConfig, type CoinSource, setConfig } from './config';

export type Side = 'buy' | 'sell' | 'income' | 'unrecorded_buy' | 'fee';

export interface Trade {
  date: string; // YYYY-MM-DD
  asset: string;
  side: Side;
  amount: number; // signed: + in, - out
  priceFiat: number | null;
  totalFiat: number | null;
  exchange: string;
  note: string;
}

/** Where the trades come from: bundled at build time, or the .sql files a server serves next to the app. */
export interface LedgerSource {
  kind: 'bundled' | 'server';
  /** When the data was built (bundled) or last modified on the server, ISO string; '' if unknown. */
  updatedAt: string;
  example: boolean;
  /** No data/config.json next to the ledgers: amounts are read as USD. */
  noConfig?: boolean;
  /** Why server data was not used although the server answered, e.g. a parse error. */
  error?: string;
}

// `let` + setLedger(): src/lib/loadLedger.ts may swap in data loaded at runtime before the first render.
// ES modules export live bindings, so every importer sees the swapped values.
export let TRADES: Trade[] = ledger.trades as Trade[];
export let LEDGER_SOURCE: LedgerSource = {
  kind: 'bundled', updatedAt: ledger.generatedAt, example: Boolean((ledger as { example?: boolean }).example),
  noConfig: (ledger as { configFound?: boolean }).configFound === false,
};
export let ASSETS: string[] = [];
export let ALT_ASSETS: string[] = [];

export function setLedger(trades: Trade[], source: LedgerSource) {
  TRADES = trades;
  LEDGER_SOURCE = source;
  ASSETS = [...new Set(TRADES.map((t) => t.asset))];
  ALT_ASSETS = ASSETS.filter((a) => a !== 'BTC');
}

/** Per-asset position computed with the average-cost method, in chronological order. */
export interface Position {
  asset: string;
  held: number;
  /** Cost basis of what is still held (income / unrecorded coins enter at zero cost). */
  costBasis: number;
  /** Realized P/L of all disposals: proceeds - average cost of the coins sold. */
  realized: number;
  boughtFiat: number;
  boughtAmount: number;
  soldFiat: number;
  soldAmount: number;
  freeAmount: number; // income + unrecorded_buy
  firstDate: string;
  lastDate: string;
  trades: Trade[];
}

export function computePosition(asset: string, trades: Trade[] = TRADES): Position {
  const list = trades.filter((t) => t.asset === asset);
  let held = 0, cost = 0, realized = 0;
  let boughtFiat = 0, boughtAmount = 0, soldFiat = 0, soldAmount = 0, freeAmount = 0;
  for (const t of list) {
    if (t.amount > 0) {
      held += t.amount;
      if (t.side === 'buy') {
        cost += t.totalFiat ?? 0;
        boughtFiat += t.totalFiat ?? 0;
        boughtAmount += t.amount;
      } else freeAmount += t.amount;
    } else {
      const out = -t.amount;
      const avg = held > 0 ? cost / held : 0;
      const removed = avg * out;
      const proceeds = t.side === 'sell' ? t.totalFiat ?? 0 : 0;
      realized += proceeds - removed;
      cost -= removed;
      held -= out;
      if (t.side === 'sell') {
        soldFiat += proceeds;
        soldAmount += out;
      }
    }
  }
  if (Math.abs(held) < 1e-9) { held = 0; cost = 0; }
  return {
    asset, held, costBasis: cost, realized, boughtFiat, boughtAmount, soldFiat, soldAmount, freeAmount,
    firstDate: list[0]?.date ?? '', lastDate: list[list.length - 1]?.date ?? '', trades: list,
  };
}


/**
 * Price sources per coin symbol: CoinGecko id for live prices, Binance USDT pairs for daily history.
 * The defaults (src/lib/coins.default.json) are BTC plus the 20 largest altcoins (no stablecoins) as of December 2026. Coins that
 * Binance doesn't list have no pairs: they get live prices, and the days before fall back to your own
 * trade prices. Add or override coins in data/coins.json (see docs/LEDGER_FORMAT.md), no rebuild needed.
 */
export const DEFAULT_COINS: Record<string, CoinSource> = defaultCoins;

// `let` + setCoins(): loadLedger.ts merges data/coins.json in before the first render (live binding, as TRADES).
export let COINS: Record<string, CoinSource> = { ...DEFAULT_COINS };
/** Ledger coins with no entry in COINS: they get a guessed Binance pair and no live price, and a banner says so. */
export let UNKNOWN_COINS: string[] = [];

export function setCoins(extra: Record<string, CoinSource>) {
  COINS = { ...DEFAULT_COINS, ...extra };
  UNKNOWN_COINS = ASSETS.filter((a) => !COINS[a]);
  for (const a of UNKNOWN_COINS) COINS[a] = { name: a, gecko: '', binance: [`${a}USDT`] };
}

// The bundled data: ledger, data/config.json and data/coins.json as scripts/build-data.mjs found them.
const bundled = ledger as { config?: AppConfig; coins?: Record<string, CoinSource> };
setConfig(bundled.config ?? { currency: 'USD' });
setLedger(TRADES, LEDGER_SOURCE);
setCoins(bundled.coins ?? {});

export const SIDE_LABEL: Record<Side, string> = {
  buy: 'Buy', sell: 'Sell', income: 'Income', unrecorded_buy: 'Unrecorded', fee: 'Fee',
};

// ---------------------------------------------------------------- dates
export const today = () => new Date().toISOString().slice(0, 10);

export function addDays(day: string, n: number): string {
  const d = new Date(day + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function dayRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Daily holdings + cumulative net invested money (buys - sell proceeds) for the given assets. */
export function dailyLedger(assets: string[], from: string, to: string) {
  const list = TRADES.filter((t) => assets.includes(t.asset));
  const days = dayRange(from, to);
  const held: Record<string, number> = Object.fromEntries(assets.map((a) => [a, 0]));
  let invested = 0;
  let k = 0;
  return days.map((day) => {
    while (k < list.length && list[k].date <= day) {
      const t = list[k++];
      held[t.asset] += t.amount;
      if (t.side === 'buy') invested += t.totalFiat ?? 0;
      if (t.side === 'sell') invested -= t.totalFiat ?? 0;
    }
    return { day, held: { ...held }, invested };
  });
}
