import type { Side, Trade } from './portfolio';

export type Currency =
  | 'USD' | 'EUR' | 'GBP' | 'CHF' | 'CZK' | 'PLN' | 'HUF' | 'SEK' | 'NOK' | 'DKK' | 'TRY'
  | 'CAD' | 'AUD' | 'NZD' | 'JPY' | 'CNY' | 'HKD' | 'SGD' | 'KRW' | 'INR' | 'IDR' | 'THB' | 'PHP' | 'MYR'
  | 'MXN' | 'BRL' | 'ZAR' | 'ILS';

export interface AppConfig {
  /** fiat currency the ledgers are recorded in */
  currency: Currency;
  /** BCP 47 locale for numbers and dates, e.g. 'en-GB', 'de-DE'; undefined = the browser's own */
  locale?: string;
}

export interface CoinSource {
  name: string;
  /** CoinGecko id (the last part of the coin's coingecko.com URL), for live prices; '' = none */
  gecko: string;
  /** Binance USDT pairs for the daily history, oldest first (a coin renamed on Binance has two) */
  binance: string[];
}

export const SIDES: Side[];
export const CURRENCIES: readonly Currency[];
export function parseInsert(sql: string, table: string): Record<string, string | number | null>[];
export function toTrades(btcSql: string, altSql?: string | null): Trade[];
export function parseConfig(raw: unknown): AppConfig;
export function parseCoins(raw: unknown): Record<string, CoinSource>;
