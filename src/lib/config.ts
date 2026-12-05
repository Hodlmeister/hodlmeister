// App settings that come with your data, not with the code: the currency the ledgers are recorded in,
// the number format, and extra coins. They are read from data/config.json and data/coins.json, bundled by
// scripts/build-data.mjs for `npm run dev` / `npm run build`, and loaded at runtime from the server's data/
// folder (src/lib/loadLedger.ts), so a Docker user changes them without rebuilding the image.
// Parsing and validation live in ledgerParse.mjs, shared with the Node build script.
import type { AppConfig, Currency } from './ledgerParse.mjs';
export { CURRENCIES, type AppConfig, type CoinSource, type Currency } from './ledgerParse.mjs';

/**
 * Rough units of each currency per USD. Only used to pick sensible default amounts and input steps
 * (e.g. a 4,000 USD order is 100,000 CZK); never for any calculation.
 */
const ROUGH_PER_USD: Record<Currency, number> = {
  USD: 1, EUR: 1, GBP: 1, CHF: 1, CZK: 25, PLN: 4, HUF: 400, SEK: 10, NOK: 10, DKK: 7, TRY: 40,
  CAD: 1.5, AUD: 1.5, NZD: 1.5, JPY: 150, CNY: 7, HKD: 8, SGD: 1.5, KRW: 1500, INR: 100, IDR: 15000,
  THB: 35, PHP: 50, MYR: 4, MXN: 20, BRL: 5, ZAR: 20, ILS: 4,
};

export let CONFIG: AppConfig = { currency: 'USD' };

export function setConfig(c: AppConfig) {
  CONFIG = c;
}

/** Fiat currency of the ledgers, e.g. 'EUR'. */
export const cur = () => CONFIG.currency;

/** A friendly round amount in the ledger currency worth roughly `usd` dollars (1, 2 or 5 × 10^n). */
export function niceAmount(usd: number): number {
  const v = usd * ROUGH_PER_USD[CONFIG.currency];
  const p = 10 ** Math.floor(Math.log10(v));
  const m = v / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}
