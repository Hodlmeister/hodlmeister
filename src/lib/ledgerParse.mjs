// Parses the files in data/ (ledger .sql, config.json, coins.json). Plain JS so both scripts/build-data.mjs
// (Node) and the browser (runtime loading from data/ on a server, e.g. the Docker image) can use it.
// The format is described in docs/LEDGER_FORMAT.md.

export const SIDES = ['buy', 'sell', 'income', 'unrecorded_buy', 'fee'];

/** Returns the rows of the first `INSERT INTO <table> (...) VALUES ...;` as objects. */
export function parseInsert(sql, table) {
  const head = new RegExp(`INSERT INTO ${table}\\s*\\(([^)]*)\\)\\s*VALUES`, 'i').exec(sql);
  if (!head) throw new Error(`No INSERT INTO ${table} found`);
  const cols = head[1].split(',').map((c) => c.trim());
  const rows = [];
  let i = head.index + head[0].length;
  let row = null;
  let tok = '';
  const pushTok = () => {
    const t = tok.trim();
    tok = '';
    if (t === '') return;
    if (t.toUpperCase() === 'NULL') return row.push(null);
    const n = Number(t);
    if (!Number.isFinite(n)) throw new Error(`${table}: "${t}" is neither a number, NULL nor a quoted text`);
    row.push(n);
  };
  for (; i < sql.length; i++) {
    const ch = sql[i];
    if (row === null) {
      if (ch === '(') row = [];
      else if (ch === ';') break;
      continue;
    }
    if (ch === "'") {
      let s = '';
      for (i++; i < sql.length; i++) {
        if (sql[i] === "'" && sql[i + 1] === "'") { s += "'"; i++; }
        else if (sql[i] === "'") break;
        else s += sql[i];
      }
      row.push(s);
    } else if (ch === ',') pushTok();
    else if (ch === ')') {
      pushTok();
      if (row.length !== cols.length) throw new Error(`${table}: row with ${row.length} values, expected ${cols.length}: ${JSON.stringify(row)}`);
      rows.push(Object.fromEntries(cols.map((c, k) => [c, row[k]])));
      row = null;
    } else tok += ch;
  }
  return rows;
}

// `price` / `total` are in the currency of data/config.json. Older ledgers named them price_czk / total_czk.
const price = (r) => r.price ?? r.price_czk ?? null;
const total = (r) => r.total ?? r.total_czk ?? null;

/** BTC rows (btc_trades) + optional altcoin rows (altcoin_trades) -> trades sorted by date, then asset. */
export function toTrades(btcSql, altSql) {
  const trades = parseInsert(btcSql, 'btc_trades').map((r) => ({
    date: r.trade_date, asset: 'BTC', side: r.side, amount: r.btc,
    priceFiat: price(r), totalFiat: total(r), exchange: r.exchange ?? '', note: r.note ?? '',
  }));
  if (altSql) {
    for (const r of parseInsert(altSql, 'altcoin_trades')) {
      if (String(r.asset).trim().toUpperCase() === 'BTC') throw new Error(`altcoin_ledger.sql ${r.trade_date}: BTC rows belong in btc_ledger.sql`);
      trades.push({
        date: r.trade_date, asset: String(r.asset).trim().toUpperCase(), side: r.side, amount: r.amount,
        priceFiat: price(r), totalFiat: total(r), exchange: r.exchange ?? '', note: r.note ?? '',
      });
    }
  }
  if (!trades.some((t) => t.asset === 'BTC')) throw new Error('btc_ledger.sql has no rows');
  for (const t of trades) {
    const where = `${t.asset} ${t.date}`;
    if (typeof t.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(t.date)) throw new Error(`${where}: trade_date must be 'YYYY-MM-DD'`);
    if (!SIDES.includes(t.side)) throw new Error(`${where}: unknown side '${t.side}' (use ${SIDES.join(', ')})`);
    if (typeof t.amount !== 'number') throw new Error(`${where}: the amount must be a number`);
  }
  trades.sort((a, b) => a.date.localeCompare(b.date) || a.asset.localeCompare(b.asset));
  return trades;
}

/**
 * Currencies that work end to end: CoinGecko quotes live prices in them and the ECB (via Frankfurter)
 * publishes a daily USD rate for them.
 */
export const CURRENCIES = [
  'USD', 'EUR', 'GBP', 'CHF', 'CZK', 'PLN', 'HUF', 'SEK', 'NOK', 'DKK', 'TRY',
  'CAD', 'AUD', 'NZD', 'JPY', 'CNY', 'HKD', 'SGD', 'KRW', 'INR', 'IDR', 'THB', 'PHP', 'MYR',
  'MXN', 'BRL', 'ZAR', 'ILS',
];

/** Validates a parsed data/config.json; throws with a readable message on a bad value. */
export function parseConfig(raw) {
  const o = raw ?? {};
  const currency = String(o.currency ?? 'USD').trim().toUpperCase();
  if (!CURRENCIES.includes(currency)) {
    throw new Error(`config.json: currency "${o.currency}" is not supported. Use one of ${CURRENCIES.join(', ')}.`);
  }
  const locale = typeof o.locale === 'string' && o.locale.trim() ? o.locale.trim() : undefined;
  if (locale) {
    try { new Intl.NumberFormat(locale); } catch { throw new Error(`config.json: locale "${locale}" is not valid (e.g. en-US, en-GB, de-DE)`); }
  }
  return locale ? { currency, locale } : { currency };
}

/** Validates a parsed data/coins.json: { "SYMBOL": { "name": ..., "gecko": ..., "binance": [...] } }. */
export function parseCoins(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('coins.json must be an object keyed by coin symbol');
  const out = {};
  for (const [sym, v] of Object.entries(raw)) {
    if (sym.startsWith('_')) continue; // "_comment" keys
    const s = sym.trim().toUpperCase();
    if (!v || typeof v !== 'object') throw new Error(`coins.json: ${sym} must be an object`);
    out[s] = {
      name: typeof v.name === 'string' && v.name ? v.name : s,
      gecko: typeof v.gecko === 'string' ? v.gecko.trim() : '',
      binance: Array.isArray(v.binance) ? v.binance.map(String) : typeof v.binance === 'string' ? [v.binance] : [`${s}USDT`],
    };
  }
  return out;
}
