import { useCallback, useEffect, useState } from 'react';
import { COINS, TRADES, type Trade, today } from './portfolio';
import { cur } from './config';

// Public, key-less, CORS-enabled sources. Nothing about the ledger is ever sent anywhere:
// requests only contain coin symbols and date ranges.
const BINANCE = 'https://data-api.binance.vision/api/v3/klines';
const FX = 'https://api.frankfurter.dev/v1';
const GECKO = 'https://api.coingecko.com/api/v3/simple/price';

const HISTORY_TTL = 6 * 3600_000;
const LIVE_INTERVAL = 60_000;

// ---------------------------------------------------------------- cache
function cacheGet<T>(key: string, ttl: number): T | null {
  try {
    const raw = localStorage.getItem('hodlmeister:' + key);
    if (!raw) return null;
    const { t, v } = JSON.parse(raw);
    return Date.now() - t < ttl ? (v as T) : null;
  } catch {
    return null;
  }
}
function cacheSet(key: string, v: unknown) {
  try {
    localStorage.setItem('hodlmeister:' + key, JSON.stringify({ t: Date.now(), v }));
  } catch {
    /* storage full or blocked - fine, we just refetch next time */
  }
}

async function getJson(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}

// ---------------------------------------------------------------- history
type DayMap = Record<string, number>;

/** Daily units of the ledger currency per USD (ECB fixings; weekends forward-filled later). USD: always 1. */
async function fetchUsdRate(from: string): Promise<DayMap> {
  const c = cur();
  if (c === 'USD') return { [from]: 1 };
  const key = 'fx:usd' + c.toLowerCase();
  const hit = cacheGet<DayMap>(key, HISTORY_TTL);
  if (hit) return hit;
  // The ECB series starts in 1999; a ledger can't predate Bitcoin anyway.
  const j = await getJson(`${FX}/${from < '1999-01-04' ? '1999-01-04' : from}..${today()}?base=USD&symbols=${c}`);
  const out: DayMap = {};
  for (const [d, r] of Object.entries(j.rates as Record<string, Record<string, number>>)) out[d] = r[c];
  cacheSet(key, out);
  return out;
}

/** Daily USDT closes for one Binance symbol, paginated (1000 candles per call). */
async function fetchKlines(symbol: string, from: string): Promise<DayMap> {
  const hit = cacheGet<DayMap>('k:' + symbol, HISTORY_TTL);
  if (hit) return hit;
  const out: DayMap = {};
  let start = Date.parse(from + 'T00:00:00Z');
  for (let page = 0; page < 10; page++) {
    const rows: [number, string, string, string, string][] = await getJson(
      `${BINANCE}?symbol=${symbol}&interval=1d&startTime=${start}&limit=1000`,
    );
    for (const k of rows) out[new Date(k[0]).toISOString().slice(0, 10)] = Number(k[4]);
    if (rows.length < 1000) break;
    start = rows[rows.length - 1][0] + 86_400_000;
  }
  cacheSet('k:' + symbol, out);
  return out;
}

export interface History {
  /** asset -> day -> close in the ledger currency (only days with data) */
  fiat: Record<string, DayMap>;
  /** asset -> day -> USD(T) close, as Binance reports it */
  usd: Record<string, DayMap>;
  usdRate: DayMap;
  missing: string[];
}

export async function loadHistory(): Promise<History> {
  const first = TRADES[0].date;
  const usdRate = await fetchUsdRate(first);
  const fxDays = Object.keys(usdRate).sort();
  const fxAt = makeFill(usdRate, fxDays);

  const fiat: Record<string, DayMap> = {};
  const usd: Record<string, DayMap> = {};
  const missing: string[] = [];
  await Promise.all(
    Object.keys(COINS)
      .filter((a) => TRADES.some((t) => t.asset === a))
      .map(async (asset) => {
        const firstTrade = TRADES.find((t) => t.asset === asset)!.date;
        const m: DayMap = {};
        const u: DayMap = {};
        for (const sym of COINS[asset].binance) {
          try {
            const k = await fetchKlines(sym, firstTrade);
            for (const [d, v] of Object.entries(k)) { u[d] = v; m[d] = v * fxAt(d); }
          } catch {
            missing.push(sym);
          }
        }
        fiat[asset] = m;
        usd[asset] = u;
      }),
  );
  return { fiat, usd, usdRate, missing };
}

/** Forward-fill lookup: the last known value on or before `day`. */
export function makeFill(map: DayMap, sortedDays = Object.keys(map).sort()) {
  return (day: string): number => {
    if (map[day] !== undefined) return map[day];
    let lo = 0, hi = sortedDays.length - 1, best = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (sortedDays[mid] <= day) { best = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return best >= 0 ? map[sortedDays[best]] : map[sortedDays[0]] ?? 0;
  };
}

/**
 * Price of an asset on a day: Binance close in the ledger currency, forward-filled; before the coin was listed
 * (or if history failed to load) falls back to the last trade price we recorded ourselves.
 */
export function priceLookup(h: History | null, asset: string) {
  const own: DayMap = {};
  for (const t of TRADES) if (t.asset === asset && t.priceFiat) own[t.date] = t.priceFiat;
  const ownFill = makeFill(own);
  const m = h?.fiat[asset] ?? {};
  const days = Object.keys(m).sort();
  const fill = makeFill(m, days);
  return (day: string) => (days.length && day >= days[0] ? fill(day) : ownFill(day));
}

/**
 * Units of the ledger currency per USD on a day (ECB fixing, forward-filled). Days before the first fixing, or every day if the
 * history failed, use `fallback` (today's rate from the live quote); null when no rate is known at all.
 */
export function fxLookup(h: History | null, fallback: number | null) {
  const days = h ? Object.keys(h.usdRate).sort() : [];
  const fill = h && days.length ? makeFill(h.usdRate, days) : null;
  return (day: string): number | null => (fill && day >= days[0] ? fill(day) : fallback ?? (fill ? fill(day) : null));
}

/**
 * USD conversion. Prices per coin are shown in USD, money stays in the ledger currency:
 * - a trade's own price converts at its trade-day rate (what the exchange showed in USD that day);
 * - break-even converts at today's rate, so "price above break-even" always means a profit in the ledger currency.
 */
export interface Fx {
  /** units of the ledger currency per USD today; null while unknown */
  now: number | null;
  at: (day: string) => number | null;
}

/** USD price of a trade, from its price in the ledger currency and that day's rate. */
export const tradeUsd = (t: Trade, fx: Fx) => {
  const r = t.priceFiat ? fx.at(t.date) : null;
  return r && t.priceFiat ? t.priceFiat / r : null;
};

/** Average buy price in USD: each priced buy's cost at its own day's rate, ÷ coins bought. */
export function avgBuyUsd(trades: Trade[], fx: Fx): number | null {
  let usd = 0, amount = 0;
  for (const t of trades) {
    if (t.side !== 'buy' || t.totalFiat == null) continue;
    const r = fx.at(t.date);
    if (!r) return null;
    usd += t.totalFiat / r;
    amount += t.amount;
  }
  return amount > 0 ? usd / amount : null;
}

/** Ledger currency per coin -> USD at today's rate (break-even, cost basis per coin). */
export const fiatToUsdNow = (v: number | null, fx: Fx) => (v != null && fx.now ? v / fx.now : null);

// ---------------------------------------------------------------- top altcoins
export interface TopAlt {
  /** CoinGecko id (matches COINS[asset].gecko for coins in the ledger) */
  id: string;
  symbol: string;
  name: string;
  usd: number;
  rank: number;
  /** the coin's own all-time high in USD and its day (YYYY-MM-DD); missing in old caches */
  ath?: number;
  athDay?: string;
}

const MARKETS = 'https://api.coingecko.com/api/v3/coins/markets';
// The ranking barely moves within a day: the list is fetched at most once a day (three calls). If a category
// list failed, the less exact result is kept for an hour only. Prices don't come from this list: its coins ride
// along in the live-price call every minute (see fetchLive), so an order always uses a current price.
const TOP_ALTS_TTL = 24 * 3600_000;
const TOP_ALTS_PARTIAL_TTL = 3600_000;
// v2: the list carries each coin's own ATH (older cached lists don't)
const cachedTopAlts = () => cacheGet<TopAlt[]>('topalts2', TOP_ALTS_TTL) ?? cacheGet<TopAlt[]>('topalts2-partial', TOP_ALTS_PARTIAL_TTL);
/** CoinGecko ids of the top altcoins, added to the live-price call; seeded from the cache so the first call has them. */
let extraLiveIds: string[] = (cachedTopAlts() ?? []).slice(0, 30).map((t) => t.id);

/**
 * The largest altcoins by market cap: no BTC, none of CoinGecko's stablecoins or tokenized assets (gold, funds,
 * T-bills, loans), and as a safety net nothing whose price stayed within 2 % over the last 7 days (pegged tokens
 * missing from those categories). The calls run one after another: CoinGecko's free API answers bursts with 429;
 * the two category lists are optional (the 2 % rule still catches most of them).
 */
async function fetchTopAlts(count: number): Promise<TopAlt[]> {
  const hit = cachedTopAlts();
  if (hit && hit.length >= count) {
    extraLiveIds = hit.slice(0, count).map((t) => t.id);
    return hit.slice(0, count);
  }
  type Row = {
    id: string; symbol: string; name: string; current_price: number; market_cap_rank: number;
    ath?: number | null; ath_date?: string | null; sparkline_in_7d?: { price: number[] };
  };
  const top: Row[] = await getJson(`${MARKETS}?vs_currency=usd&order=market_cap_desc&per_page=100&page=1&sparkline=true`);
  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let complete = true;
  const category = async (c: string): Promise<Row[]> => {
    const url = `${MARKETS}?vs_currency=usd&category=${c}&order=market_cap_desc&per_page=250&page=1`;
    for (let attempt = 0; attempt < 2; attempt++) {
      await pause(attempt ? 5000 : 1500); // spaced out: back-to-back calls get 429
      try { return await getJson(url); } catch { /* try once more */ }
    }
    complete = false;
    return [];
  };
  const stables = await category('stablecoins');
  const tokenized = await category('tokenized-products');
  // Fallback while a category list is missing: the best-known tokenized assets that move unlike $1
  const known = complete ? [] : ['tether-gold', 'pax-gold', 'figure-heloc'];
  const skip = new Set(['bitcoin', ...known, ...stables.map((x) => x.id), ...tokenized.map((x) => x.id)]);
  const pegged = (r: Row) => {
    const p = r.sparkline_in_7d?.price?.filter((x) => x > 0) ?? [];
    return p.length > 24 && Math.max(...p) / Math.min(...p) < 1.02;
  };
  const out = top
    .filter((r) => !skip.has(r.id) && !pegged(r) && r.current_price > 0)
    .map((r): TopAlt => ({
      id: r.id, symbol: r.symbol.toUpperCase(), name: r.name, usd: r.current_price, rank: r.market_cap_rank,
      ...(r.ath && r.ath_date ? { ath: r.ath, athDay: r.ath_date.slice(0, 10) } : {}),
    }));
  cacheSet(complete ? 'topalts2' : 'topalts2-partial', out);
  extraLiveIds = out.slice(0, count).map((t) => t.id);
  return out.slice(0, count);
}

/** Top `count` altcoins (see fetchTopAlts); null while loading or when CoinGecko can't be reached. */
export function useTopAlts(count = 20) {
  const [list, setList] = useState<TopAlt[] | null>(null);
  useEffect(() => {
    let cancelled = false, timer = 0;
    // CoinGecko's free API rate-limits (429): try again a minute later, three times at most
    const load = (attempt: number) =>
      fetchTopAlts(count)
        .then((l) => { if (!cancelled) setList(l); })
        .catch(() => { if (!cancelled && attempt < 3) timer = window.setTimeout(() => load(attempt + 1), 60_000); });
    load(0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [count]);
  return list;
}

// ---------------------------------------------------------------- live
export interface Live {
  /** price in the ledger currency */
  fiat: number;
  usd: number;
  /** 24 h change of the USD price, % */
  change24h: number | null;
}

/** Live prices of the ledger's coins (keyed by symbol) and of the top altcoins (keyed 'cg:' + CoinGecko id), one call. */
async function fetchLive(): Promise<Record<string, Live>> {
  const ids = [...new Set([...Object.values(COINS).map((c) => c.gecko), ...extraLiveIds].filter(Boolean))].join(',');
  const c = cur().toLowerCase();
  const j = await getJson(`${GECKO}?ids=${ids}&vs_currencies=${c === 'usd' ? 'usd' : `usd,${c}`}&include_24hr_change=true`);
  const out: Record<string, Live> = {};
  const live = (p: Record<string, number | undefined> | undefined) =>
    p?.[c] && p.usd ? { fiat: p[c]!, usd: p.usd, change24h: p.usd_24h_change ?? null } : null;
  for (const [asset, c] of Object.entries(COINS)) {
    const v = live(j[c.gecko]);
    if (v) out[asset] = v;
  }
  for (const id of extraLiveIds) {
    const v = live(j[id]);
    if (v) out[`cg:${id}`] = v;
  }
  cacheSet('live:' + c, out);
  return out;
}

export function usePrices() {
  const [history, setHistory] = useState<History | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [live, setLive] = useState<Record<string, Live> | null>(() => cacheGet('live:' + cur().toLowerCase(), 24 * 3600_000));
  const [liveAt, setLiveAt] = useState<Date | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);

  const refreshLive = useCallback(async () => {
    try {
      setLive(await fetchLive());
      setLiveAt(new Date());
      setLiveError(null);
    } catch (e) {
      setLiveError(String(e));
    }
  }, []);

  useEffect(() => {
    loadHistory().then(setHistory).catch((e) => setHistoryError(String(e)));
    refreshLive();
    const id = setInterval(refreshLive, LIVE_INTERVAL);
    return () => clearInterval(id);
  }, [refreshLive]);

  return { history, historyError, live, liveAt, liveError, refreshLive };
}
