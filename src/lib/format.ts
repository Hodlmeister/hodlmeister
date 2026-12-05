import { CONFIG } from './config';

// Formatters are built on first use and cached per locale + options: data/config.json (currency, locale)
// is only known once the data has loaded, after this module was imported.
const cache = new Map<string, Intl.NumberFormat>();
const nfx = (opts: Intl.NumberFormatOptions) => {
  const key = (CONFIG.locale ?? '') + JSON.stringify(opts);
  let f = cache.get(key);
  if (!f) cache.set(key, (f = new Intl.NumberFormat(CONFIG.locale, opts)));
  return f;
};
const nf = (min: number, max: number) => nfx({ minimumFractionDigits: min, maximumFractionDigits: max });

/** Non-breaking space: a number never wraps away from its unit, nor a date apart. */
export const NB = ' ';

/** The ledger currency's symbol in the configured locale, e.g. '€', 'Kč', '$'. */
export const curSymbol = () =>
  nfx({ style: 'currency', currency: CONFIG.currency }).formatToParts(0).find((p) => p.type === 'currency')?.value ?? CONFIG.currency;

/** Money in the ledger currency; `digits` = fixed decimals (default: whole units). */
export const fmtFiat = (v: number | null | undefined, digits = 0) =>
  v == null || !isFinite(v)
    ? '—'
    : nfx({ style: 'currency', currency: CONFIG.currency, minimumFractionDigits: digits, maximumFractionDigits: digits })
        .format(v).replace(/\s/g, NB);

export const fmtSignedFiat = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '') + fmtFiat(Math.abs(v));

export const fmtPct = (v: number | null | undefined, digits = 1) =>
  v == null || !isFinite(v) ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${nf(digits, digits).format(Math.abs(v))}${NB}%`;

/** A BTC amount with the ₿ sign: 0.01234567 ₿ */
export const fmtBtc = (v: number) => `${nf(8, 8).format(v)}${NB}₿`;

export const fmtAmount = (v: number) => {
  const a = Math.abs(v);
  return a >= 1000 ? nf(0, 2).format(v) : a >= 1 ? nf(2, 4).format(v) : nf(2, 8).format(v);
};

export const fmtNum = (v: number, digits = 0) => nf(digits, digits).format(v);

const usd = (min: number, max: number) =>
  nfx({ style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', minimumFractionDigits: min, maximumFractionDigits: max });

/** Whole dollars, e.g. a BTC price: $97,250. '—' when unknown (no USD rate yet). */
export const fmtUsd = (v: number | null | undefined) => (v == null || !isFinite(v) ? '—' : usd(0, 0).format(v));

/** A price per coin in USD, with as many decimals as small coins need: $97,250 · $3.42 · $0.08731. */
export const fmtUsdPrice = (v: number | null | undefined) => {
  if (v == null || !isFinite(v)) return '—';
  const a = Math.abs(v);
  return a >= 100 ? usd(0, 0).format(v) : a >= 1 ? usd(2, 2).format(v) : usd(2, 5).format(v);
};

/** Compact axis label: $97K / $1.2M */
export const fmtCompactUsd = (v: number) =>
  nfx({ style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', notation: 'compact', maximumFractionDigits: 1 }).format(v);

/** A price per coin in the ledger currency, with as many decimals as small coins need. */
export const fmtUnitPrice = (v: number | null) => {
  if (v == null) return '—';
  return v >= 100 ? fmtFiat(v) : v >= 1 ? fmtFiat(v, 2) : fmtFiatDigits(v, 2, 5);
};
const fmtFiatDigits = (v: number, min: number, max: number) =>
  nfx({ style: 'currency', currency: CONFIG.currency, minimumFractionDigits: min, maximumFractionDigits: max }).format(v).replace(/\s/g, NB);

/** Compact axis label in the ledger currency: €1.2M / 850K Kč */
export const fmtCompactFiat = (v: number) =>
  nfx({ style: 'currency', currency: CONFIG.currency, notation: 'compact', maximumFractionDigits: 1 }).format(v).replace(/\s/g, NB);

/** A trade day (YYYY-MM-DD) in the configured locale, e.g. Dec 5, 2026 / 5 Dec 2026. */
export const fmtDate = (d: string) => {
  const [y, m, day] = d.split('-').map(Number);
  const key = 'date' + (CONFIG.locale ?? '');
  let f = dateFmt.get(key);
  if (!f) dateFmt.set(key, (f = new Intl.DateTimeFormat(CONFIG.locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })));
  return f.format(new Date(Date.UTC(y, m - 1, day))).replace(/\s/g, NB);
};
const dateFmt = new Map<string, Intl.DateTimeFormat>();

export const sats = (btc: number) => Math.round(btc * 1e8);

export const tone = (v: number) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');
