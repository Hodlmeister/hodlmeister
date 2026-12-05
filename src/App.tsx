import { useEffect, useMemo, useState } from 'react';
import { ALT_ASSETS, LEDGER_SOURCE, TRADES, UNKNOWN_COINS, computePosition, today } from './lib/portfolio';
import { type Fx, avgBuyUsd, fxLookup, makeFill, priceLookup, usePrices } from './lib/prices';
import { fmtDate, fmtPct, fmtUsd, tone } from './lib/format';
import { computePhases, marketAgeDays, useMarket } from './lib/market';
import { DominanceChart, MarketCapChart, PriceChart, ValueChart } from './components/charts';
import { HomeView } from './home/HomeView';
import { Backdrop, useBackdropPref } from './components/Backdrop';
import { useNetwork } from './lib/mempool';
import { useTheme } from './lib/theme';
import { CONFIG, cur } from './lib/config';
import {
  Allocation, AltForecast, AltYearTable, Altcoins, BtcTiles, ExchangeTable, Forecast, Hero, MarketByYear, MarketCycles, SectionHead,
  TradesTable, YearTable,
} from './components/sections';

type Tab = 'home' | 'bitcoin' | 'altcoins';
const TABS: [Tab, string][] = [['home', 'Home'], ['bitcoin', 'Bitcoin'], ['altcoins', 'Altcoins']];

/** The active tab lives in the URL hash (#bitcoin, #altcoins; none = Home), so a reload or Back keeps it. */
function useTab() {
  const read = (): Tab => {
    const h = location.hash.slice(1);
    return h === 'bitcoin' || h === 'altcoins' ? h : 'home';
  };
  const [tab, setTab] = useState<Tab>(read);
  useEffect(() => {
    const on = () => setTab(read());
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  const go = (t: Tab) => {
    if (t === tab) return;
    if (t !== 'home') location.hash = t;
    else history.pushState(null, '', location.pathname + location.search);
    setTab(t);
    scrollTo({ top: 0 });
  };
  return { tab, go };
}

/** Publishes the sticky top bar's height as --topbar-h (it wraps onto two rows on narrow screens). */
function useTopbarHeight() {
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>('.topbar');
    if (!bar) return;
    const set = () => document.documentElement.style.setProperty('--topbar-h', `${bar.offsetHeight}px`);
    const ro = new ResizeObserver(set);
    ro.observe(bar);
    set();
    return () => ro.disconnect();
  }, []);
}

export default function App() {
  const { pref, resolved, cycle } = useTheme();
  const { tab, go } = useTab();
  const backdrop = useBackdropPref();
  useTopbarHeight();
  // the live Bitcoin network: shown on Home, and its new blocks send a wave over the background sphere
  const net = useNetwork(tab === 'home');
  const { history, historyError, live, liveAt, liveError, refreshLive } = usePrices();
  // Whole-market history and the bull / bear phases from it; without the file, phases are simply not shown.
  const { market } = useMarket();
  const phases = useMemo(() => (market ? computePhases(market.days) : null), [market]);

  const btc = useMemo(() => computePosition('BTC'), []);
  const alts = useMemo(() => ALT_ASSETS.map((a) => computePosition(a)), []);

  const priceNow = useMemo(() => {
    const lookups = Object.fromEntries(['BTC', ...ALT_ASSETS].map((a) => [a, priceLookup(history, a)]));
    const t = today();
    return (asset: string) => live?.[asset]?.fiat ?? lookups[asset](t);
  }, [history, live]);

  const btcLive = live?.BTC;
  const lastAltTrade = useMemo(() => TRADES.filter((t) => t.asset !== 'BTC').at(-1)?.date ?? null, []);
  // Ledger currency per USD: from the live quote, else the last ECB fixing in the price history
  const usdRate = useMemo(() => {
    if (btcLive?.usd) return btcLive.fiat / btcLive.usd;
    const days = history ? Object.keys(history.usdRate).sort() : [];
    return days.length ? history!.usdRate[days[days.length - 1]] : null;
  }, [btcLive, history]);
  // Prices per coin are shown in USD, money in the ledger currency. Trade prices convert at their own day's rate.
  const fx: Fx = useMemo(() => ({ now: usdRate, at: fxLookup(history, usdRate) }), [history, usdRate]);
  const priceUsd = useMemo(() => {
    const t = today();
    const fills = Object.fromEntries(Object.entries(history?.usd ?? {}).map(([a, m]) => [a, makeFill(m)]));
    return (asset: string): number | null =>
      live?.[asset]?.usd ?? (history?.usd[asset] && Object.keys(history.usd[asset]).length ? fills[asset](t) : usdRate ? priceNow(asset) / usdRate : null);
  }, [history, live, usdRate, priceNow]);
  const avgBuy = useMemo(() => avgBuyUsd(btc.trades, fx), [btc, fx]);
  const breakEven = btc.held && usdRate ? btc.costBasis / btc.held / usdRate : null;

  // Last all-time high in USD (the high in another currency can fall on another day)
  const btcAth = useMemo(() => {
    const m = history?.usd.BTC;
    let day = '', price = -1;
    if (m) for (const [d, v] of Object.entries(m)) if (v > price) { price = v; day = d; }
    const live = btcLive?.usd ?? 0;
    return live > price ? { price: live, day: today() } : price > 0 ? { price, day } : null;
  }, [history, btcLive]);

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <button className="brand" onClick={() => go('home')} title="Home"><img src="favicon.svg" alt="" /> Hodlmeister <small>self-hosted</small></button>
          <nav className="tabs" role="tablist" aria-label="View">
            {TABS.map(([k, label]) => (
              <button key={k} role="tab" aria-selected={tab === k} aria-controls={`view-${k}`} onClick={() => go(k)}>{label}</button>
            ))}
          </nav>
          <div className="ticker">
            {btcLive ? (
              <>
                <span className="price" title="BTC/USD, live from CoinGecko">{fmtUsd(btcLive.usd)}</span>
                {btcLive.change24h != null && <span className={tone(btcLive.change24h)}>{fmtPct(btcLive.change24h)} 24h</span>}
              </>
            ) : (
              <span className="sub">{liveError ? 'Live price unavailable' : 'Loading price…'}</span>
            )}
            <button className="icon-btn" onClick={refreshLive} title={liveAt ? `Updated ${liveAt.toLocaleTimeString(CONFIG.locale)} · auto-refresh every minute` : 'Refresh'} aria-label="Refresh prices">↻</button>
            <button
              className="icon-btn bg-toggle" onClick={backdrop.toggle} aria-pressed={backdrop.on}
              title={`Background animation: ${backdrop.on ? 'on' : 'off'}`} aria-label="Background animation"
            >✦</button>
            <button className="icon-btn" onClick={cycle} title={`Theme: ${pref}`} aria-label={`Theme: ${pref}`}>
              {pref === 'auto' ? '◐' : pref === 'dark' ? '☾' : '☀'}
            </button>
          </div>
        </div>
      </header>

      <Backdrop on={backdrop.on} theme={resolved} home={tab === 'home'} pulse={net.newBlocks} />

      <main className="wrap">
        {LEDGER_SOURCE.error && <div className="banner"><b>Ledger error.</b> {LEDGER_SOURCE.error}</div>}
        {LEDGER_SOURCE.example && (
          <div className="banner">
            <b>Example data.</b> These are made-up trades. Locally, put your own <code>data/btc_ledger.sql</code> (and optionally <code>data/altcoin_ledger.sql</code> and <code>data/config.json</code>) next to <code>data/*.example.*</code> and restart <code>npm run dev</code>. In Docker, mount the folder with those files to <code>/usr/share/nginx/html/data</code>. See the README.
          </div>
        )}
        {LEDGER_SOURCE.noConfig && !LEDGER_SOURCE.example && (
          <div className="banner">
            <b>No data/config.json.</b> Your amounts are read as USD. If your ledger is in another currency, copy <code>data/config.example.json</code> to <code>data/config.json</code> and set <code>"currency"</code> (e.g. EUR, GBP, CZK).
          </div>
        )}
        {UNKNOWN_COINS.length > 0 && (
          <div className="banner">
            <b>No price source for {UNKNOWN_COINS.join(', ')}.</b> Daily history is tried from Binance ({UNKNOWN_COINS.map((a) => `${a}USDT`).join(', ')}), there is no live price, and missing days use your own trade prices. Add {UNKNOWN_COINS.length > 1 ? 'them' : 'it'} to <code>data/coins.json</code> (see docs/LEDGER_FORMAT.md).
          </div>
        )}
        {(historyError || (liveError && !btcLive)) && (
          <div className="banner">
            {historyError && <>Price history could not be loaded ({historyError}); charts and values fall back to your own trade prices. </>}
            {liveError && !btcLive && <>Live prices unavailable; showing the last daily close.</>}
          </div>
        )}

        <div id="view-home" role="tabpanel" hidden={tab !== 'home'}>
          <section className="home">
            <HomeView btc={btc} alts={alts} priceNow={priceNow} theme={resolved} active={tab === 'home'} net={net} />
          </section>
        </div>

        <div id="view-bitcoin" role="tabpanel" hidden={tab !== 'bitcoin'}>
          <Hero btc={btc} priceNow={priceNow} priceUsd={priceUsd} change24h={btcLive?.change24h ?? null} />

          <section>
            <SectionHead title="Bitcoin" sub={`${TRADES.filter((t) => t.asset === 'BTC').length} ledger rows since ${btc.firstDate.slice(0, 4)}`} />
            <BtcTiles btc={btc} priceNow={priceNow} priceUsd={priceUsd} fx={fx} />
          </section>

          <section>
            <PriceChart history={history} livePrice={btcLive?.usd ?? null} avgBuy={avgBuy} breakEven={breakEven} fx={fx} phases={phases} theme={resolved} active={tab === 'bitcoin'} />
            <div className="grid cols-2" style={{ marginTop: 14 }}>
              <ValueChart history={history} live={live} phases={phases} theme={resolved} active={tab === 'bitcoin'} />
              <ExchangeTable btc={btc} fx={fx} />
            </div>
          </section>

          <section>
            <SectionHead title="Forecast" sub="Plan a BTC order and see your bitcoin at today's price vs. a new all-time high" />
            <Forecast
              btcHeld={btc.held} btcCostBasis={btc.costBasis}
              currentPrice={priceNow('BTC')} currentUsd={priceUsd('BTC')} ath={btcAth} usdRate={usdRate}
            />
          </section>

          <section>
            <YearTable btc={btc} fx={fx} phases={phases} />
          </section>

          <section>
            <TradesTable scope="btc" priceUsd={priceUsd} fx={fx} phases={phases} />
          </section>

          <section>
            <SectionHead title="How the numbers are made" />
            <div className="card notes">
              <ul>
                <li><b>Source of truth:</b> <code>data/btc_ledger.sql</code> and the optional <code>data/altcoin_ledger.sql</code>, both recorded in {cur()} (<code>data/config.json</code>). They stay on your machine or server (git-ignored). On a server (Docker) replace a file and reload the page; locally restart <code>npm run dev</code>.</li>
                <li><b>USD and {cur()}:</b> prices per coin are shown in USD, everything you own, paid or received in {cur()}. A trade's price converts at its own day's USD/{cur()} rate (ECB), so averages read like the exchange showed them. Break-even converts at today's rate: above it, the position is in profit in {cur()}.</li>
                <li><b>Average-cost method:</b> each sell removes (average cost per coin × coins sold) from the cost basis; realized P/L is the proceeds minus that. Income and unrecorded coins enter at zero cost.</li>
                <li><b>All-time result</b> = value today + all sell proceeds − all buy costs. It equals realized + unrealized P/L.</li>
                <li><b>Prices:</b> live from CoinGecko (every minute); daily history from Binance USDT closes, with ECB USD/{cur()} rates from Frankfurter, cached in the browser for 6 h. Only coin symbols and dates are sent; the ledger never leaves your machine.</li>
                <li><b>Bitcoin network (Home):</b> blocks, fees, mempool, difficulty and the latest transactions live from <a href="https://mempool.space/" target="_blank" rel="noreferrer">mempool.space</a>'s public WebSocket (REST as a fallback), only while Home is open. Nothing about your ledger is sent.</li>
                <li><b>Bull / bear phases:</b> from BTC's market cap in CoinMarketCap's daily market history (<code>public/market-history.json</code>, refreshed by <code>npm run data</code> when older than 3 days, or <code>npm run market</code>). A cycle top is an all-time high that holds for a year or is followed by a 40 % fall; the bear phase lasts until the lowest point before the next top. The running bear phase ends once its low is confirmed (the market cap doubled from it, or it held for a year), so the latest turn shows up with a delay.</li>
                <li><b>Accumulation / profit-taking year:</b> more {cur()} went into BTC buys than came out of sells, or the other way round.</li>
              </ul>
            </div>
          </section>
        </div>

        <div id="view-altcoins" role="tabpanel" hidden={tab !== 'altcoins'}>
          <section>
            <SectionHead title="Altcoins" sub={lastAltTrade ? `${ALT_ASSETS.length} coins · last trade ${fmtDate(lastAltTrade)}` : 'No altcoin ledger'} />
            {ALT_ASSETS.length > 0 && <Altcoins alts={alts} priceNow={priceNow} priceUsd={priceUsd} fx={fx} />}
          </section>

          {ALT_ASSETS.length > 0 && (
            <section>
              <SectionHead title="Altcoin hopium" />
              <AltForecast alts={alts} priceNow={priceNow} priceUsd={priceUsd} fx={fx} market={market} live={live} />
            </section>
          )}

          {ALT_ASSETS.length > 0 && (
            <section>
              <AltYearTable history={history} priceNow={priceNow} phases={phases} />
            </section>
          )}

          {market && phases && (
            <>
              <section>
                <SectionHead
                  title="Crypto market"
                  sub={`Total market cap, BTC vs. altcoin dominance and the bull / bear phases of the cycle${marketAgeDays(market) > 7 ? ` · data until ${fmtDate(market.days[market.days.length - 1].day)} (rebuild to refresh)` : ''}`}
                />
                <div className="grid cols-2">
                  <MarketCapChart market={market} phases={phases} theme={resolved} active={tab === 'altcoins'} />
                  <DominanceChart market={market} phases={phases} theme={resolved} active={tab === 'altcoins'} />
                </div>
              </section>
              <section>
                <MarketCycles market={market} phases={phases} />
              </section>
              <section>
                <MarketByYear market={market} phases={phases} />
              </section>
            </>
          )}

          {ALT_ASSETS.length > 0 && (
            <>
              <section>
                <Allocation positions={[btc, ...alts]} priceNow={priceNow} />
              </section>
              <section>
                <TradesTable scope="alts" priceUsd={priceUsd} fx={fx} phases={phases} />
              </section>
              <section>
                <div className="card notes">
                  <ul>
                    <li><b>Crypto-funded buys</b> are valued at that day's market price, so swaps between coins don't count as new money. BTC received for an altcoin only counts if it is also in btc_ledger.sql.</li>
                    <li><b>Altcoin hopium:</b> every coin is multiplied by the same factor as the altcoin market cap without stablecoins (CoinMarketCap's all-but-BTC minus DefiLlama's stablecoin supply). Single coins can do much better or much worse than the market.</li>
                    <li><b>Market data:</b> CoinMarketCap's daily global metrics since April 28, 2013 and DefiLlama's stablecoin supply, stored in <code>public/market-history.json</code> at build time (their endpoint can't be called from a browser). It is as fresh as the last <code>npm run data</code> / build; ETH dominance is only reported from 2021.</li>
                  </ul>
                </div>
              </section>
            </>
          )}
        </div>

        <div className="footer">
          {LEDGER_SOURCE.kind === 'server' ? 'Ledger loaded from data/*.sql' : 'Data built'}
          {LEDGER_SOURCE.updatedAt ? ` ${new Date(LEDGER_SOURCE.updatedAt).toLocaleString(CONFIG.locale)}` : ''} · charts by <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">TradingView Lightweight Charts</a>
        </div>
      </main>
    </>
  );
}
