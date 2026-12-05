import { useEffect, useState } from 'react';

// Whole-market daily history (public/market-history.json, made by scripts/market-history.mjs from
// CoinMarketCap) and the bull / bear phases of the market cycle derived from it.

export interface MarketDay {
  day: string;
  /** total crypto market cap, USD */
  total: number;
  /** everything except BTC, USD (stablecoins included, as CoinMarketCap counts it) */
  alt: number;
  /** stablecoin supply, USD (0 before DefiLlama's data starts, late 2017) */
  stable: number;
  /** altcoins without stablecoins, USD: what moves with the market */
  altEx: number;
  /** BTC market cap, USD (total - alt) */
  btc: number;
  /** BTC share of the total, % */
  btcDom: number;
  /** ETH share of the total, %; null where the source has no value (before 2021) */
  ethDom: number | null;
}

export interface Market {
  days: MarketDay[];
  updatedAt: string;
  source: string;
}

export interface Phase {
  kind: 'bull' | 'bear';
  /** first day (a cycle bottom, a peak, or the first day of data) */
  from: string;
  /** last day: the next turning point, or the last day of data while the phase is still running */
  to: string;
  ongoing: boolean;
}

/** Loads the snapshot once. null while loading or when the file is missing (the market views then hide). */
export function useMarket() {
  const [market, setMarket] = useState<Market | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch('market-history.json', { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j: { rows: [string, number, number, number, number, number?][]; updatedAt: string; source: string }) => {
        if (cancelled) return;
        const days = j.rows.map(([day, total, alt, btcDom, ethDom, stable = 0]) => ({
          day, total: total * 1e9, alt: alt * 1e9, stable: stable * 1e9, altEx: (alt - stable) * 1e9,
          btc: (total - alt) * 1e9, btcDom, ethDom: ethDom > 0 ? ethDom : null,
        }));
        setMarket({ days, updatedAt: j.updatedAt, source: j.source });
      })
      .catch((e) => { if (!cancelled) setError(String(e)); });
    return () => { cancelled = true; };
  }, []);
  return { market, marketError: error };
}

const DAY = 86_400_000;
const ms = (d: string) => Date.parse(d + 'T00:00:00Z');

/**
 * Bull / bear phases from BTC's market cap (supply grows slowly, so its turning points are the price's):
 * - a cycle peak is an all-time high that then stays unbroken for a year, or that is followed by a 40 %
 *   drawdown before it is broken (so a fresh peak is recognised before the year is up);
 * - a cycle bottom is the lowest day between two peaks. After the last peak the market is in a bear
 *   phase until its low is confirmed: the market cap doubled from it, or it held for a year.
 * Bull runs from a bottom to the next peak, bear from a peak to the next bottom.
 */
export function computePhases(days: MarketDay[]): Phase[] {
  if (days.length < 2) return [];
  const v = days.map((d) => d.btc);
  const peaks: number[] = [];
  let best = -1;
  for (let i = 0; i < days.length; i++) {
    if (v[i] <= best) continue;
    best = v[i];
    const limit = ms(days[i].day) + 365 * DAY;
    let low = v[i], confirmed = true;
    for (let j = i + 1; j < days.length; j++) {
      if (v[j] > v[i]) { confirmed = ms(days[j].day) > limit; break; }
      low = Math.min(low, v[j]);
      if (ms(days[j].day) > limit) break;
    }
    // unbroken to the end of the data but younger than a year: only a peak after a 40 % fall
    const young = ms(days[days.length - 1].day) <= limit;
    if (confirmed && (!young || low <= v[i] * 0.6)) peaks.push(i);
  }

  const lowBetween = (a: number, b: number) => {
    let m = a;
    for (let j = a; j <= b; j++) if (v[j] < v[m]) m = j;
    return m;
  };
  const turns: { i: number; kind: 'peak' | 'bottom' }[] = [];
  peaks.forEach((p, k) => {
    if (k > 0) turns.push({ i: lowBetween(peaks[k - 1], p), kind: 'bottom' });
    turns.push({ i: p, kind: 'peak' });
  });
  const last = days.length - 1;
  if (peaks.length) {
    const p = peaks[peaks.length - 1];
    const m = lowBetween(p, last);
    const held = ms(days[last].day) - ms(days[m].day) >= 365 * DAY;
    const doubled = v.slice(m).some((x) => x >= v[m] * 2);
    if (m > p && (held || doubled)) turns.push({ i: m, kind: 'bottom' });
  }

  const out: Phase[] = [];
  let from = 0;
  // before the first turning point: rising into a peak = bull, falling to a bottom = bear
  for (const t of turns) {
    if (t.i > from) out.push({ kind: t.kind === 'peak' ? 'bull' : 'bear', from: days[from].day, to: days[t.i].day, ongoing: false });
    from = t.i;
  }
  const lastTurn = turns[turns.length - 1];
  out.push({ kind: !lastTurn || lastTurn.kind === 'bottom' ? 'bull' : 'bear', from: days[from].day, to: days[last].day, ongoing: true });
  return out;
}

/** The phase a day falls in (a turning-point day belongs to the phase it starts); null outside the data. */
export function phaseAt(phases: Phase[], day: string): Phase | null {
  for (let k = phases.length - 1; k >= 0; k--) {
    const p = phases[k];
    if (day >= p.from) return day <= p.to || p.ongoing ? p : null;
  }
  return null;
}

/** The market day on or before `day` (binary search); null before the first. */
export function marketAt(days: MarketDay[], day: string): MarketDay | null {
  let lo = 0, hi = days.length - 1, best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (days[mid].day <= day) { best = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return best >= 0 ? days[best] : null;
}

/** Days since the snapshot's last day; the market views flag it when it is more than a week old. */
export const marketAgeDays = (m: Market) =>
  Math.floor((Date.now() - Date.parse(m.days[m.days.length - 1].day + 'T00:00:00Z')) / DAY);

export const PHASE_LABEL = { bull: 'Bull', bear: 'Bear' } as const;
