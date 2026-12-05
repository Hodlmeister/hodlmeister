import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { COINS, SIDE_LABEL, TRADES, today, type Position, type Side, type Trade } from '../lib/portfolio';
import { type Fx, type History, type Live, avgBuyUsd, fiatToUsdNow, priceLookup, tradeUsd, useTopAlts } from '../lib/prices';
import { PHASE_LABEL, marketAgeDays, marketAt, phaseAt, type Market, type Phase } from '../lib/market';
import {
  fmtAmount, fmtBtc, fmtFiat, fmtDate, fmtNum, fmtPct, fmtSignedFiat, fmtUsd, fmtUsdPrice, sats, tone,
} from '../lib/format';
import { cur, niceAmount } from '../lib/config';

/** Today's price per coin in the ledger currency, for values. */
export type PriceNow = (asset: string) => number;
/** Today's price per coin in USD, for display; null while unknown. */
export type PriceUsd = (asset: string) => number | null;

// ---------------------------------------------------------------- small pieces
export function Tile({ label, value, sub, hint, wide }: {
  label: string; value: React.ReactNode; sub?: React.ReactNode; hint?: string;
  /** takes the whole row on phones, for a long label */
  wide?: boolean;
}) {
  return (
    <div className={`card tile${wide ? ' wide' : ''}`}>
      <div className="label"><span className="label-text" title={label}>{label}</span>{hint && <span className="info" title={hint}>i</span>}</div>
      <div className="value">{value}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}

export function SectionHead({ id, title, sub, children }: { id?: string; title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="section-head" id={id}>
      <h2>{title}</h2>
      {sub && <p>{sub}</p>}
      {children && <><div className="spacer" />{children}</>}
    </div>
  );
}

/** "Bull" / "Bear" with a colored dot; the word carries the meaning, the color only repeats it. */
export function PhaseChip({ phase }: { phase: Phase | null }) {
  if (!phase) return null;
  return (
    <span className={`phase-chip ${phase.kind}`} title={`${PHASE_LABEL[phase.kind]} market ${phase.ongoing ? 'since' : 'from'} ${fmtDate(phase.from)}${phase.ongoing ? '' : ` to ${fmtDate(phase.to)}`}`}>
      <i />{PHASE_LABEL[phase.kind]}
    </span>
  );
}

const DAY_MS = 86_400_000;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);

/** Days of each phase inside [from, to], in order. */
function phaseSplit(phases: Phase[], from: string, to: string) {
  const out: { phase: Phase; days: number }[] = [];
  for (const p of phases) {
    const a = p.from > from ? p.from : from;
    const end = p.ongoing ? to : p.to;
    const b = end < to ? end : to;
    if (a < b) out.push({ phase: p, days: daysBetween(a, b) });
  }
  return out;
}

/** A year (or any span) that crosses phases: a thin two-color bar plus the majority phase's name. */
function PhaseSplit({ parts }: { parts: { phase: Phase; days: number }[] }) {
  if (!parts.length) return null;
  const total = parts.reduce((s, x) => s + x.days, 0);
  const major = [...parts].sort((a, b) => b.days - a.days)[0];
  const title = parts.map((x) => `${PHASE_LABEL[x.phase.kind]} ${x.days} days`).join(' · ');
  return (
    <span className="phase-split" title={title}>
      <span className="phase-bar" aria-hidden="true">
        {parts.map((x, i) => <span key={i} className={x.phase.kind} style={{ flexGrow: x.days / total }} />)}
      </span>
      {PHASE_LABEL[major.phase.kind]}{parts.length > 1 && <span className="muted"> {Math.round((major.days / total) * 100)} %</span>}
    </span>
  );
}

/** What you did in a year: bought more than sold, sold more than bought, or neither but still held coins. */
type YearKind = 'accum' | 'profit' | 'hodl';
const YEAR_KIND_LABEL: Record<YearKind, string> = { accum: 'Accumulation', profit: 'Profit-taking', hodl: 'Hodl' };
const yearKind = (fiatIn: number, fiatOut: number, holding: boolean): YearKind | null =>
  fiatOut > fiatIn ? 'profit' : fiatIn > 0 ? 'accum' : holding ? 'hodl' : null;

function YearKindPill({ kind }: { kind: YearKind | null }) {
  return kind ? <span className={`pill ${kind}`}>{YEAR_KIND_LABEL[kind]}</span> : null;
}

function YearKindLegend() {
  return (
    <>
      <span className="pill accum">Accumulation</span> more {cur()} went into buys than came out of sells ·{' '}
      <span className="pill profit">Profit-taking</span> sells brought in more than buys cost ·{' '}
      <span className="pill hodl">Hodl</span> no buys or sells, just held
    </>
  );
}

// ---------------------------------------------------------------- hero (Bitcoin tab: BTC only)
export function Hero({ btc, priceNow, priceUsd, change24h }: {
  btc: Position; priceNow: PriceNow; priceUsd: PriceUsd;
  /** BTC's 24h price change in %, from the live quote; null without one */
  change24h: number | null;
}) {
  const value = btc.held * priceNow('BTC');
  const pl = value + btc.soldFiat - btc.boughtFiat;
  // what the BTC held gained or lost over the last 24 h: today's value minus the value at the price 24 h ago
  const day = change24h != null ? value - value / (1 + change24h / 100) : null;

  return (
    <div className="hero">
      <div className="card hero-main">
        <div className="eyebrow">Bitcoin · today</div>
        <div className="hero-value">{fmtFiat(value)}</div>
        <div className="muted">{fmtBtc(btc.held)} at {fmtUsd(priceUsd('BTC'))} / BTC</div>
        <div className="hero-row">
          {day != null && <div><span>Last 24 h</span><span className={tone(day)}>{fmtSignedFiat(day)}</span></div>}
          <div><span>Sats</span><span>{fmtNum(sats(btc.held))}</span></div>
          <div><span>Net cash in</span><span>{fmtSignedFiat(btc.boughtFiat - btc.soldFiat)}</span></div>
        </div>
      </div>
      <div className="card hero-main">
        <div className="eyebrow">Bitcoin all-time result</div>
        <div className="hero-value hero-value-sm">
          <span className={tone(pl)}>{fmtSignedFiat(pl)}</span>
        </div>
        <div className="muted">value today + everything sold − everything bought</div>
        <div className="hero-row">
          <div><span>Bought</span><span>{fmtFiat(btc.boughtFiat)}</span></div>
          <div><span>Sold</span><span>{fmtFiat(btc.soldFiat)}</span></div>
          <div><span>Held value</span><span>{fmtFiat(value)}</span></div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- BTC tiles
export function BtcTiles({ btc, priceNow, priceUsd, fx }: { btc: Position; priceNow: PriceNow; priceUsd: PriceUsd; fx: Fx }) {
  const p = priceNow('BTC');
  const pUsd = priceUsd('BTC');
  const value = btc.held * p;
  const unreal = value - btc.costBasis;
  const avgBuy = avgBuyUsd(btc.trades, fx);
  const breakEven = btc.held ? fiatToUsdNow(btc.costBasis / btc.held, fx) : null;
  const sells = btc.trades.filter((t) => t.side === 'sell');
  const lastSell = sells[sells.length - 1];
  const run = btc.trades.filter((t) => t.side === 'buy' && (!lastSell || t.date > lastSell.date));
  const runBtc = run.reduce((s, t) => s + t.amount, 0);
  const runFiat = run.reduce((s, t) => s + (t.totalFiat ?? 0), 0);
  const runAvg = avgBuyUsd(run, fx);

  return (
    <div className="tiles">
      <Tile label="Holdings" value={fmtBtc(btc.held)} sub={`${fmtNum(sats(btc.held))} sats`} />
      <Tile label="Value now" value={fmtFiat(value)} sub={<>at {fmtUsd(pUsd)} / BTC</>} />
      <Tile
        label="Unrealized P/L"
        hint="Value now − cost basis of the coins still held (average-cost method)."
        value={<span className={tone(unreal)}>{fmtSignedFiat(unreal)}</span>}
        sub={<span className={tone(unreal)}>{fmtPct((unreal / btc.costBasis) * 100)}</span>}
      />
      <Tile
        label="Realized P/L"
        hint="For each sell: proceeds − (average cost per BTC at that moment × BTC sold)."
        value={<span className={tone(btc.realized)}>{fmtSignedFiat(btc.realized)}</span>}
        sub={`${sells.length} sells, ${fmtBtc(btc.soldAmount)}`}
      />
      <Tile
        label="Cost basis"
        hint="What the BTC still held cost you, after the sells took their average-cost share out. Income and unrecorded coins enter at zero cost. Break-even = cost basis ÷ BTC held, in USD at today's USD rate."
        value={fmtFiat(btc.costBasis)}
        sub={<>break-even <b>{fmtUsd(breakEven)}</b> / BTC</>}
      />
      <Tile
        label="Average buy price"
        hint="Each buy's cost converted to USD at that day's rate, ÷ BTC bought, over priced buys only. The second number also counts income / unrecorded coins at zero cost."
        value={fmtUsd(avgBuy)}
        sub={<>{fmtUsd(avgBuy != null ? (avgBuy * btc.boughtAmount) / (btc.boughtAmount + btc.freeAmount) : null)} incl. free coins</>}
      />
      <Tile
        label="Net cash flow"
        hint="Money put in (buys) − money taken out (sells). Negative = more came out than went in."
        value={fmtSignedFiat(btc.boughtFiat - btc.soldFiat)}
        sub={<>in {fmtFiat(btc.boughtFiat)} · out {fmtFiat(btc.soldFiat)}</>}
      />
      {run.length > 0 && (
        <Tile
          wide label={lastSell ? `Stacking since last sell (${fmtDate(lastSell.date)})` : 'Stacking'}
          value={`+${fmtBtc(runBtc)}`}
          sub={<>{run.length} buys · {fmtFiat(runFiat)} · avg {fmtUsd(runAvg)}{runAvg && pUsd ? <> <span className={tone(pUsd - runAvg)}>({fmtPct((pUsd / runAvg - 1) * 100)})</span></> : null}</>}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- allocation
/** Colors for the altcoins with a color of their own, largest first (see coinPalette). */
const SLOT_VARS = ['--c-slot1', '--c-slot2', '--c-slot3', '--c-slot4'];
const darkInk = (a: string) => a === 'BTC'; // orange takes near-black ink

/**
 * Coins with a color of their own: bitcoin orange, and your largest altcoins held by today's value in violet /
 * blue shades; the rest grey. Every view computes it from the same positions and prices, so a coin has the same
 * color everywhere.
 */
export function coinPalette(alts: Position[], priceNow: PriceNow) {
  const ranked = alts
    .filter((p) => p.asset !== 'BTC' && p.held > 0)
    .map((p) => ({ asset: p.asset, v: p.held * priceNow(p.asset) }))
    .sort((a, b) => b.v - a.v || a.asset.localeCompare(b.asset))
    .slice(0, SLOT_VARS.length)
    .map((x) => x.asset);
  const color = (a: string) =>
    a === 'BTC' ? 'var(--btc)' : ranked.includes(a) ? `var(${SLOT_VARS[ranked.indexOf(a)]})` : 'var(--c-other)';
  return { slots: ['BTC', ...ranked], color };
}

export function Allocation({ positions, priceNow }: { positions: Position[]; priceNow: PriceNow }) {
  const { slots, color: assetColor } = coinPalette(positions, priceNow);
  const build = (get: (p: Position) => number) => {
    const named = slots.map((a) => {
      const p = positions.find((x) => x.asset === a);
      return { asset: a, v: p ? get(p) : 0 };
    });
    const other = positions.filter((p) => !slots.includes(p.asset)).reduce((s, p) => s + get(p), 0);
    const parts = [...named, { asset: 'Other', v: other }].filter((x) => x.v > 0);
    const total = parts.reduce((s, x) => s + x.v, 0);
    return { parts: parts.map((x) => ({ ...x, share: x.v / total })), total };
  };
  const otherAssets = positions.filter((p) => !slots.includes(p.asset) && p.held > 0).map((p) => p.asset);
  const rows = [
    { label: 'By market value', ...build((p) => p.held * priceNow(p.asset)) },
    { label: 'By cost basis', ...build((p) => p.costBasis) },
  ];
  return (
    <div className="card">
      <h3>Allocation</h3>
      <div className="muted">Each coin's share of today's value vs. its share of what you paid.</div>
      {rows.map((r) => (
        <div className="alloc-row" key={r.label}>
          <div className="alloc-label"><span>{r.label}</span><span>{fmtFiat(r.total)}</span></div>
          <div className="alloc-bar" role="img" aria-label={`${r.label}: ` + r.parts.map((p) => `${p.asset} ${fmtPct(p.share * 100).replace('+', '')}`).join(', ')}>
            {r.parts.map((p) => (
              <div
                key={p.asset}
                className={darkInk(p.asset) ? 'dark-ink' : ''}
                style={{ flex: `${p.share} 1 0`, background: assetColor(p.asset) }}
                title={`${p.asset}: ${fmtFiat(p.v)} (${(p.share * 100).toFixed(1)} %)`}
              >
                {p.share > 0.09 ? `${p.asset} ${(p.share * 100).toFixed(0)} %` : ''}
              </div>
            ))}
          </div>
        </div>
      ))}
      <div className="legend" style={{ marginTop: 12 }}>
        {rows[0].parts.map((p) => (
          <span className="key" key={p.asset}><i className="dot" style={{ background: assetColor(p.asset) }} />{p.asset === 'Other' ? `Other (${otherAssets.join(', ')})` : p.asset}</span>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- per-year
export function YearTable({ btc, fx, phases }: { btc: Position; fx: Fx; phases: Phase[] | null }) {
  const thisYear = today().slice(0, 4);
  const years = useMemo(() => {
    type Row = { buys: number; fiatIn: number; btcIn: number; btcOut: number; btcFee: number; fiatOut: number; trades: Trade[] };
    const empty = (): Row => ({ buys: 0, fiatIn: 0, btcIn: 0, btcOut: 0, btcFee: 0, fiatOut: 0, trades: [] });
    const m = new Map<string, Row>();
    m.set(thisYear, empty()); // the running year shows up even before its first trade
    for (const t of btc.trades) {
      const y = t.date.slice(0, 4);
      const r = m.get(y) ?? empty();
      r.trades.push(t);
      if (t.side === 'buy') { r.buys++; r.fiatIn += t.totalFiat ?? 0; r.btcIn += t.amount; }
      else if (t.side === 'sell') { r.btcOut -= t.amount; r.fiatOut += t.totalFiat ?? 0; }
      else if (t.side === 'fee') r.btcFee += t.amount; // network / withdrawal fees: only lower the holdings
      else r.btcIn += t.amount; // income / unrecorded coins count as acquired, at zero cost
      m.set(y, r);
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [btc, thisYear]);
  const max = Math.max(1, ...years.map(([, r]) => r.fiatIn));
  const avgUsd = (trades: Trade[]) => fmtUsd(avgBuyUsd(trades, fx));
  let running = 0;
  return (
    <div className="card">
      <h3>Bitcoin by year</h3>
      <div className="muted">
        <YearKindLegend />
        {phases && <> · Market: bull / bear share of the year</>}
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th className="l">Year</th>{phases && <th className="l">Market</th>}<th className="l">Your year</th><th>Buys</th><th className="l">{cur()} spent</th><th />
              <th title="Bought + income / unrecorded coins">BTC acquired</th><th title="Average price of the priced buys in USD, each at its day's USD rate (free coins not included)">Avg buy price</th><th>BTC sold</th><th>{cur()} received</th><th title="After network and withdrawal fees. For the running year: today">Holdings at year end</th>
            </tr>
          </thead>
          <tbody>
            {years.map(([y, r]) => {
              running += r.btcIn - r.btcOut + r.btcFee;
              const kind = yearKind(r.fiatIn, r.fiatOut, running > 1e-9);
              const end = y === thisYear ? today() : `${y}-12-31`;
              return (
                <tr key={y}>
                  <td className="l">{y}{y === thisYear && <span className="muted"> so far</span>}</td>
                  {phases && <td className="l"><PhaseSplit parts={phaseSplit(phases, `${y}-01-01`, end)} /></td>}
                  <td className="l"><YearKindPill kind={kind} /></td>
                  <td>{r.buys || ''}</td>
                  <td className="bar-cell l"><div style={{ width: `${(r.fiatIn / max) * 100}%` }} title={fmtFiat(r.fiatIn)} /></td>
                  <td>{r.fiatIn ? fmtFiat(r.fiatIn) : ''}</td>
                  <td>{r.btcIn ? fmtBtc(r.btcIn) : ''}</td>
                  <td>{r.buys ? avgUsd(r.trades) : ''}</td>
                  <td>{r.btcOut ? fmtBtc(r.btcOut) : ''}</td>
                  <td>{r.fiatOut ? fmtFiat(r.fiatOut) : ''}</td>
                  <td>{fmtBtc(running)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td className="l">Total</td>
              {phases && <td />}<td />
              <td>{years.reduce((s, [, r]) => s + r.buys, 0)}</td>
              <td />
              <td>{fmtFiat(btc.boughtFiat)}</td>
              <td>{fmtBtc(btc.boughtAmount + btc.freeAmount)}</td>
              <td>{avgUsd(btc.trades)}</td>
              <td>{fmtBtc(btc.soldAmount)}</td>
              <td>{fmtFiat(btc.soldFiat)}</td>
              <td>{fmtBtc(btc.held)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- altcoins per year
/**
 * The altcoin counterpart of "Bitcoin by year": buys, sells and realized P/L per year (average cost per coin),
 * and what the altcoins held at year end were worth in money and in BTC (value ÷ BTC's price that day).
 */
export function AltYearTable({ history, priceNow, phases }: { history: History | null; priceNow: PriceNow; phases: Phase[] | null }) {
  const thisYear = today().slice(0, 4);
  const years = useMemo(() => {
    const alts = TRADES.filter((t) => t.asset !== 'BTC');
    if (!alts.length) return [];
    const px = new Map<string, (day: string) => number>();
    const price = (a: string, day: string) => {
      if (day >= today()) return priceNow(a); // the running year: live price
      if (!px.has(a)) px.set(a, priceLookup(history, a));
      return px.get(a)!(day);
    };
    const held = new Map<string, number>(), cost = new Map<string, number>();
    type Row = { y: string; buys: number; fiatIn: number; fiatOut: number; realized: number; value: number; btc: number | null };
    const out: Row[] = [];
    let k = 0;
    for (let y = Number(alts[0].date.slice(0, 4)); y <= Number(thisYear); y++) {
      const ys = String(y), end = ys === thisYear ? today() : `${ys}-12-31`;
      const r: Row = { y: ys, buys: 0, fiatIn: 0, fiatOut: 0, realized: 0, value: 0, btc: null };
      for (; k < alts.length && alts[k].date <= end; k++) {
        const t = alts[k];
        const h = held.get(t.asset) ?? 0, c = cost.get(t.asset) ?? 0;
        if (t.amount > 0) {
          held.set(t.asset, h + t.amount);
          if (t.side === 'buy') { cost.set(t.asset, c + (t.totalFiat ?? 0)); r.buys++; r.fiatIn += t.totalFiat ?? 0; }
        } else {
          // same average-cost method as the positions: a disposal takes its share of the cost basis out
          const removed = h > 0 ? (c / h) * -t.amount : 0;
          held.set(t.asset, h + t.amount);
          cost.set(t.asset, c - removed);
          if (t.side === 'sell') { r.fiatOut += t.totalFiat ?? 0; r.realized += (t.totalFiat ?? 0) - removed; }
          else r.realized -= removed; // fees and coins sent away realize a loss of their cost
        }
      }
      for (const [a, n] of held) if (n > 1e-9) r.value += n * price(a, end);
      const btcFiat = price('BTC', end);
      r.btc = btcFiat > 0 ? r.value / btcFiat : null;
      out.push(r);
    }
    return out;
  }, [history, priceNow, thisYear]);
  if (!years.length) return null;
  const max = Math.max(1, ...years.map((r) => r.fiatIn));
  const last = years[years.length - 1];
  const sum = (f: (r: (typeof years)[number]) => number) => years.reduce((s, r) => s + f(r), 0);
  const totalRealized = sum((r) => r.realized);
  return (
    <div className="card">
      <h3>Altcoins by year</h3>
      <div className="muted">
        <YearKindLegend /> · Value in ₿ = what the altcoins held were worth in bitcoin that day
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th className="l">Year</th>{phases && <th className="l">Market</th>}<th className="l">Your year</th><th>Buys</th>
              <th className="l">{cur()} spent</th><th />
              <th>{cur()} received</th>
              <th title="Sell proceeds − average cost of the coins sold (fees and coins sent away count at their cost)">Realized P/L</th>
              <th title="Altcoins held at year end × that day's close. For the running year: today">Value at year end</th>
              <th title="The same value in BTC: value ÷ BTC's price that day">Value in ₿</th>
              <th title="Change of the value in BTC vs. the previous year end, your buys and sells included">Change in ₿</th>
            </tr>
          </thead>
          <tbody>
            {years.map((r, i) => {
              const kind = yearKind(r.fiatIn, r.fiatOut, r.value > 0);
              const prev = i > 0 ? years[i - 1].btc : null;
              const chg = prev && r.btc != null ? (r.btc / prev - 1) * 100 : null;
              return (
                <tr key={r.y}>
                  <td className="l">{r.y}{r.y === thisYear && <span className="muted"> so far</span>}</td>
                  {phases && <td className="l"><PhaseSplit parts={phaseSplit(phases, `${r.y}-01-01`, r.y === thisYear ? today() : `${r.y}-12-31`)} /></td>}
                  <td className="l"><YearKindPill kind={kind} /></td>
                  <td>{r.buys || ''}</td>
                  <td className="bar-cell alt l"><div style={{ width: `${(r.fiatIn / max) * 100}%` }} title={fmtFiat(r.fiatIn)} /></td>
                  <td>{r.fiatIn ? fmtFiat(r.fiatIn) : ''}</td>
                  <td>{r.fiatOut ? fmtFiat(r.fiatOut) : ''}</td>
                  <td className={tone(r.realized)}>{Math.abs(r.realized) >= 1 ? fmtSignedFiat(r.realized) : ''}</td>
                  <td>{fmtFiat(r.value)}</td>
                  <td>{r.btc != null ? fmtBtc(r.btc) : '—'}</td>
                  <td className={tone(chg ?? 0)}>{chg != null ? fmtPct(chg, 0) : ''}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td className="l">Total</td>
              {phases && <td />}<td />
              <td>{sum((r) => r.buys)}</td>
              <td />
              <td>{fmtFiat(sum((r) => r.fiatIn))}</td>
              <td>{fmtFiat(sum((r) => r.fiatOut))}</td>
              <td className={tone(totalRealized)}>{fmtSignedFiat(totalRealized)}</td>
              <td>{fmtFiat(last.value)}</td>
              <td>{last.btc != null ? fmtBtc(last.btc) : '—'}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- per-exchange
export function ExchangeTable({ btc, fx }: { btc: Position; fx: Fx }) {
  const rows = useMemo(() => {
    const m = new Map<string, { n: number; fiatIn: number; btcIn: number; btcOut: number; fiatOut: number; first: string; last: string; trades: Trade[] }>();
    for (const t of btc.trades) {
      if (t.side === 'fee') continue; // fees are not trades (and 'Wallet' fees have no exchange)
      const r = m.get(t.exchange) ?? { n: 0, fiatIn: 0, btcIn: 0, btcOut: 0, fiatOut: 0, first: t.date, last: t.date, trades: [] };
      r.n++; r.last = t.date; r.trades.push(t);
      if (t.side === 'buy') { r.fiatIn += t.totalFiat ?? 0; r.btcIn += t.amount; }
      else if (t.side === 'sell') { r.btcOut -= t.amount; r.fiatOut += t.totalFiat ?? 0; }
      m.set(t.exchange, r);
    }
    return [...m.entries()].sort((a, b) => a[1].first.localeCompare(b[1].first));
  }, [btc]);
  return (
    <div className="card">
      <h3>Bitcoin by exchange</h3>
      <div className="table-wrap">
        <table>
          <thead><tr><th className="l">Exchange</th><th>Active</th><th>Trades</th><th>{cur()} spent</th><th>Avg buy</th><th>{cur()} received</th></tr></thead>
          <tbody>
            {rows.map(([ex, r]) => (
              <tr key={ex}>
                <td className="l">{ex}</td>
                <td>{r.first.slice(0, 4)}–{r.last.slice(0, 4)}</td>
                <td>{r.n}</td>
                <td>{fmtFiat(r.fiatIn)}</td>
                <td>{r.btcIn ? fmtUsd(avgBuyUsd(r.trades, fx)) : '—'}</td>
                <td>{r.fiatOut ? fmtFiat(r.fiatOut) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- altcoins
const DUST_USD = 20;

function MiniTrades({ trades }: { trades: Trade[] }) {
  return (
    <details>
      <summary>{trades.length} ledger rows</summary>
      <div className="table-wrap">
        <table>
          <tbody>
            {trades.map((t, i) => (
              <tr key={i}>
                <td className="l">{t.date}</td>
                <td className="l"><span className={`pill ${t.side}`}>{SIDE_LABEL[t.side]}</span></td>
                <td>{fmtAmount(t.amount)}</td>
                <td>{t.totalFiat != null ? fmtFiat(t.totalFiat) : '—'}</td>
                <td className="l muted">{t.exchange}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function Altcoins({ alts, priceNow, priceUsd, fx }: { alts: Position[]; priceNow: PriceNow; priceUsd: PriceUsd; fx: Fx }) {
  const { color: assetColor } = coinPalette(alts, priceNow);
  const withValue = alts.map((p) => ({ p, price: priceUsd(p.asset), value: p.held * priceNow(p.asset) }))
    .sort((a, b) => b.value - a.value);
  const main = withValue.filter((x) => x.value >= niceAmount(DUST_USD));
  const small = withValue.filter((x) => x.value < niceAmount(DUST_USD));
  const totalValue = withValue.reduce((s, x) => s + x.value, 0);
  const totalCost = alts.reduce((s, p) => s + p.costBasis, 0);
  const totalRealized = alts.reduce((s, p) => s + p.realized, 0);
  const allTime = totalValue + alts.reduce((s, p) => s + p.soldFiat - p.boughtFiat, 0);

  return (
    <>
      <div className="tiles" style={{ marginBottom: 14 }}>
        <Tile label="Altcoin value" value={fmtFiat(totalValue)} sub={`${withValue.filter((x) => x.p.held > 0).length} coins held`} />
        <Tile label="Cost basis" value={fmtFiat(totalCost)} hint="Includes crypto-funded buys valued at the market price of the day." />
        <Tile label="Unrealized P/L" value={<span className={tone(totalValue - totalCost)}>{fmtSignedFiat(totalValue - totalCost)}</span>} sub={<span className={tone(totalValue - totalCost)}>{fmtPct(((totalValue - totalCost) / totalCost) * 100)}</span>} />
        <Tile label="Realized P/L" value={<span className={tone(totalRealized)}>{fmtSignedFiat(totalRealized)}</span>} sub={`${alts.reduce((n, p) => n + p.trades.filter((t) => t.side === 'sell').length, 0)} sells`} />
        <Tile label="All-time result" value={<span className={tone(allTime)}>{fmtSignedFiat(allTime)}</span>} hint="Value today + all sell proceeds − all buy costs, across every altcoin." />
      </div>
      <div className="coins">
        {main.map(({ p, price, value }) => {
          const unreal = value - p.costBasis;
          return (
            <div className="card" key={p.asset}>
              <div className="coin-head">
                <div className="coin-badge" style={{ background: assetColor(p.asset), color: darkInk(p.asset) ? '#0b0b0b' : '#fff' }}>{p.asset}</div>
                <div>
                  <div className="name">{COINS[p.asset]?.name ?? p.asset}</div>
                  <div className="amt">{fmtAmount(p.held)} {p.asset}</div>
                </div>
                <div className="right">
                  <div className="v">{fmtFiat(value)}</div>
                  <div className={tone(unreal)} style={{ fontSize: 13 }}>{fmtPct((unreal / p.costBasis) * 100)}</div>
                </div>
              </div>
              <div className="kv">
                <span>Cost basis</span><span>{fmtFiat(p.costBasis)}</span>
                <span>Price now</span><span>{fmtUsdPrice(price)}</span>
                <span title="Each buy's cost at that day's USD rate ÷ coins bought">Avg buy price</span><span>{fmtUsdPrice(avgBuyUsd(p.trades, fx))}</span>
                <span title="Cost basis ÷ coins held, at today's USD rate">Break-even</span><span>{fmtUsdPrice(p.held ? fiatToUsdNow(p.costBasis / p.held, fx) : null)}</span>
                <span>Unrealized P/L</span><span className={tone(unreal)}>{fmtSignedFiat(unreal)}</span>
                {Math.abs(p.realized) >= 1 && <><span>Realized P/L</span><span className={tone(p.realized)}>{fmtSignedFiat(p.realized)}</span></>}
                {p.freeAmount > 0 && <><span>Earned / staked</span><span>{fmtAmount(p.freeAmount)}</span></>}
                <span>Held since</span><span>{fmtDate(p.firstDate)}</span>
              </div>
              <MiniTrades trades={p.trades} />
            </div>
          );
        })}
        <div className="card">
          <h3>Small &amp; closed positions</h3>
          <div className="muted" style={{ marginBottom: 8 }}>Under {fmtFiat(niceAmount(DUST_USD))} today, or fully sold</div>
          <div className="table-wrap">
            <table>
              <thead><tr><th className="l">Coin</th><th>Held</th><th>Value</th><th>Realized</th></tr></thead>
              <tbody>
                {small.map(({ p, value }) => (
                  <tr key={p.asset}>
                    <td className="l">{p.asset}</td>
                    <td>{p.held ? fmtAmount(p.held) : 'closed'}</td>
                    <td>{fmtFiat(value)}</td>
                    <td className={tone(p.realized)}>{Math.abs(p.realized) >= 1 ? fmtSignedFiat(p.realized) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- forecast
const groupFmt = { format: (v: number) => fmtNum(v, 0) };
const digitsBefore = (s: string, pos: number) => s.slice(0, pos).replace(/\D/g, '').length;

/** Whole-unit money field that shows thousands separators (1,250,000) while you type and keeps the caret in place. */
function MoneyInput({ id, value, onChange, step = 1000, label, unit = cur() }: {
  id: string; value: number; onChange: (v: number) => void; step?: number; label?: string; unit?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null); // digits left of the caret, restored after reformatting
  const text = value > 0 ? groupFmt.format(value) : '';

  // Stepper buttons: click = one step, press and hold = keeps stepping. Refs keep the repeat on the latest value.
  const valueRef = useRef(value);
  valueRef.current = value;
  const timers = useRef<{ delay?: number; repeat?: number }>({});
  const stopRepeat = () => { clearTimeout(timers.current.delay); clearInterval(timers.current.repeat); };
  useEffect(() => stopRepeat, []);
  const bump = (dir: 1 | -1) => {
    const next = Math.max(0, valueRef.current + dir * step);
    if (next === 0) stopRepeat(); // the − button disables itself at 0 and would never see pointerup
    onChange(next);
  };
  const startRepeat = (dir: 1 | -1) => {
    stopRepeat();
    bump(dir);
    timers.current.delay = window.setTimeout(() => { timers.current.repeat = window.setInterval(() => bump(dir), 70); }, 400);
  };
  const stepLabel = `${groupFmt.format(step)} ${unit}`;

  useLayoutEffect(() => {
    const el = ref.current, want = caret.current;
    if (!el || want == null || document.activeElement !== el) return;
    caret.current = null;
    let pos = 0;
    for (let seen = 0; pos < el.value.length && seen < want; pos++) if (/\d/.test(el.value[pos])) seen++;
    el.setSelectionRange(pos, pos);
  });

  return (
    <div className="money">
      <input
        ref={ref} id={id} type="text" inputMode="numeric" autoComplete="off" placeholder="0" aria-label={label}
        value={text}
        onChange={(e) => {
          const el = e.target;
          const digits = el.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 12);
          const next = digits ? Number(digits) : 0;
          if (next === value) return; // e.g. a letter typed: React restores the text, nothing re-renders
          caret.current = digitsBefore(el.value, el.selectionStart ?? el.value.length);
          onChange(next);
        }}
        onKeyDown={(e) => {
          const el = e.currentTarget;
          const s = el.selectionStart ?? 0;
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            onChange(Math.max(0, value + (e.key === 'ArrowUp' ? step : -step)));
          } else if (s === el.selectionEnd) {
            // step over a separator so Backspace / Delete remove the neighbouring digit
            if (e.key === 'Backspace' && s > 0 && /\D/.test(el.value[s - 1])) el.setSelectionRange(s - 1, s - 1);
            if (e.key === 'Delete' && s < el.value.length && /\D/.test(el.value[s])) el.setSelectionRange(s + 1, s + 1);
          }
        }}
      />
      <span className="money-unit">{unit}</span>
      <div className="stepper">
        {([1, -1] as const).map((dir) => (
          <button
            key={dir} type="button" tabIndex={-1}
            aria-label={`${dir > 0 ? 'Increase' : 'Decrease'} by ${stepLabel}`}
            title={`${dir > 0 ? '+' : '−'}${stepLabel} (or ${dir > 0 ? '↑' : '↓'} key)`}
            disabled={dir < 0 && value <= 0}
            onPointerDown={(e) => { if (e.button !== 0) return; e.preventDefault(); startRepeat(dir); }}
            onPointerUp={stopRepeat} onPointerLeave={stopRepeat} onPointerCancel={stopRepeat}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); bump(dir); } }}
          >
            <svg viewBox="0 0 10 6" aria-hidden="true"><path d={dir > 0 ? 'M1 5l4-4 4 4' : 'M1 1l4 4 4-4'} /></svg>
          </button>
        ))}
      </div>
    </div>
  );
}

type Scenario = 'today' | 'ath' | 'ath25' | 'custom';
interface ScenarioDef { key: Scenario; label: string; title: string; when: string; usable: boolean }
interface Part { key: string; v: number; color: string; dark?: boolean }

function ScenarioSeg({ scenarios, active, onChange }: { scenarios: ScenarioDef[]; active: Scenario; onChange: (s: Scenario) => void }) {
  return (
    <div className="seg seg-lg" role="group" aria-label="Scenario">
      {scenarios.map((s) => (
        <button
          key={s.key} aria-pressed={s.key === active} onClick={() => onChange(s.key)} disabled={!s.usable}
          title={s.usable ? s.title : 'Needs data that is not loaded yet'}
        >{s.label}</button>
      ))}
    </div>
  );
}

/** The scenario's result: headline value, change vs. today, a segmented bar of what it is made of, details. */
function ForecastResult({ title, when, scope, value, baseline, priceLine, parts, children }: {
  title: string; when: string; scope?: string; value: number; baseline: number; priceLine: React.ReactNode;
  parts: Part[]; children: React.ReactNode;
}) {
  const diff = value - baseline;
  return (
    <>
      <div className="eyebrow forecast-eyebrow">
        <b>{title}</b> {when}
        {scope && <span className="forecast-scope">{scope}</span>}
      </div>
      <div className="hero-value">{fmtFiat(value)}</div>
      <div className="forecast-sub">
        {Math.abs(diff) < 0.5
          ? <span className="delta">today's value</span>
          : <span className={`delta ${tone(diff)}`}>{fmtSignedFiat(diff)} · {fmtPct((diff / baseline) * 100)} vs today</span>}
        <span>{priceLine}</span>
      </div>

      <div className="alloc-bar forecast-bar" role="img" aria-label={parts.map((p) => `${p.key} ${fmtFiat(p.v)}`).join(', ')}>
        {parts.map((p) => {
          const share = value > 0 ? p.v / value : 0;
          return (
            <div
              key={p.key} className={p.dark ? 'dark-ink' : ''}
              style={{ flex: `${Math.max(share, 0.003)} 1 0`, background: p.color }}
              title={`${p.key}: ${fmtFiat(p.v)} (${(share * 100).toFixed(1)} %)`}
            >
              {share > 0.09 ? `${(share * 100).toFixed(0)} %` : ''}
            </div>
          );
        })}
      </div>
      <div className="forecast-legend">
        {parts.map((p) => (
          <div key={p.key}>
            <span><i style={{ background: p.color }} />{p.key}</span>
            <span>{fmtFiat(p.v)}</span>
          </div>
        ))}
      </div>
      {children}
    </>
  );
}

/** Bitcoin only: the BTC held plus a planned order, at today's price or a target price. */
export function Forecast({ btcHeld, btcCostBasis, currentPrice, currentUsd, ath, usdRate }: {
  btcHeld: number; btcCostBasis: number;
  /** today's BTC price in the ledger currency (the order is paid in it) */
  currentPrice: number;
  /** today's BTC price in USD; null while unknown */
  currentUsd: number | null;
  /** last all-time high of BTC in USD */
  ath: { price: number; day: string } | null;
  /** ledger currency per USD today: scenario prices are in USD, the value in the ledger currency; null while unknown. */
  usdRate: number | null;
}) {
  const nowUsd = currentUsd ?? (usdRate ? currentPrice / usdRate : null);
  const athUsd = ath?.price ?? nowUsd ?? 0;
  const [amount, setAmount] = useState(() => niceAmount(4000));
  const [scen, setScen] = useState<Scenario>('ath');
  // Custom price is typed in USD; until the user types one, default to ~1.5 × ATH rounded to $10k.
  const [customUsd, setCustomUsd] = useState<number | null>(null);
  const custom = customUsd ?? Math.round((athUsd * 1.5) / 10000) * 10000;

  // Without a USD rate only today's price (known in the ledger currency) can be valued.
  const fxOk = usdRate != null;
  const athDay = ath ? ` (${fmtDate(ath.day)})` : '';
  const scenarios: (ScenarioDef & { usd: number | null })[] = [
    { key: 'today', label: 'Today', title: "Today's BTC price", when: "at today's BTC price", usd: nowUsd, usable: true },
    { key: 'ath', label: 'Last ATH', title: `Last all-time high, ${fmtUsd(athUsd)}${athDay}`, when: `if BTC returns to its last all-time high${athDay}`, usd: athUsd, usable: fxOk },
    { key: 'ath25', label: 'ATH +25 %', title: `Last all-time high + 25 %, ${fmtUsd(athUsd * 1.25)}`, when: 'if BTC climbs 25 % above its last all-time high', usd: athUsd * 1.25, usable: fxOk },
    { key: 'custom', label: 'Custom', title: 'A BTC price you type in, in USD', when: `if BTC reaches ${fmtUsd(custom)}`, usd: custom, usable: fxOk },
  ];
  const active = scenarios.find((s) => s.key === scen && s.usable) ?? scenarios[0];
  const price = active.key === 'today' ? currentPrice : active.usd! * usdRate!;
  const toUsd = (v: number) => (usdRate ? v / usdRate : null);

  const addBtc = currentPrice > 0 ? amount / currentPrice : 0;
  const totalBtc = btcHeld + addBtc;
  const beBefore = btcHeld > 0 ? btcCostBasis / btcHeld : 0;
  const beAfter = totalBtc > 0 ? (btcCostBasis + amount) / totalBtc : 0;

  return (
    <div className="card hero-main forecast">
      <div className="forecast-controls">
        <div>
          <label className="field-label" htmlFor="fc-amount">Money ready to order</label>
          <MoneyInput id="fc-amount" value={amount} onChange={setAmount} step={niceAmount(400)} />
        </div>
        <div>
          <span className="field-label">If BTC reaches</span>
          <ScenarioSeg scenarios={scenarios} active={active.key} onChange={setScen} />
        </div>
        {active.key === 'custom' && (
          <div>
            <label className="field-label" htmlFor="fc-price">Custom BTC price</label>
            <MoneyInput id="fc-price" value={custom} onChange={setCustomUsd} step={10000} unit="USD" />
          </div>
        )}
      </div>

      <ForecastResult
        title={amount > 0 ? 'Bitcoin value after this order' : 'Bitcoin value'} when={active.when}
        scope="The BTC you hold + this order. Altcoins have their own forecast on the Altcoins tab."
        value={totalBtc * price} baseline={totalBtc * currentPrice}
        priceLine={<>at {fmtUsd(active.usd)} / BTC{usdRate && cur() !== 'USD' ? <> · 1 USD = {fmtNum(usdRate, 2)} {cur()}</> : null}</>}
        parts={[
          { key: 'BTC you hold', v: btcHeld * price, color: 'var(--btc)', dark: true },
          { key: 'This order', v: addBtc * price, color: 'repeating-linear-gradient(135deg, var(--btc) 0 5px, color-mix(in srgb, var(--btc) 55%, transparent) 5px 10px)', dark: true },
        ]}
      >
        <div className="forecast-kv">
          <OrderFacts items={[
            { label: 'You receive', value: fmtBtc(addBtc), sub: <>{fmtNum(sats(addBtc))} sats at {fmtUsd(nowUsd)}</> },
            { label: amount > 0 ? 'BTC held after order' : 'BTC held', value: fmtBtc(totalBtc), sub: amount > 0 ? <>now {fmtBtc(btcHeld)}</> : undefined },
            { label: 'Break-even now → after order', value: beforeAfter(fmtUsd(toUsd(beBefore)), fmtUsd(toUsd(beAfter))) },
          ]} />
        </div>
      </ForecastResult>
    </div>
  );
}

const fmtCap = (v: number | null | undefined) =>
  v == null || !isFinite(v) ? '—' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2 }).format(v);

type Fact = { label: string; value: React.ReactNode; sub?: React.ReactNode };

/**
 * A few facts about a planned order. Wide screens: side by side, label above value, hairlines between the columns.
 * Phones: one row each, label left and value right, hairlines between the rows.
 */
function OrderFacts({ items }: { items: Fact[] }) {
  return (
    <dl className="facts" style={{ '--n': items.length } as React.CSSProperties}>
      {items.map((f) => (
        <div key={f.label}>
          <dt>{f.label}</dt>
          <dd>{f.value}{f.sub && <small>{f.sub}</small>}</dd>
        </div>
      ))}
    </dl>
  );
}

/** "$379 → $651": the value before muted, the one after the order in full. */
const beforeAfter = (before: string, after: string) => <><span className="was">{before}</span> → {after}</>;

/**
 * The coin the order goes into. It changes only the mix and that coin's break-even, never the total: every coin
 * moves by the same multiple as the altcoin market.
 */
function OrderPanel({ picker, sym, amount, add, heldBefore, pUsd, source, beBefore, beAfter, factor, ownAth }: {
  /** the "Into" coin picker */
  picker: React.ReactNode;
  sym: string; amount: number; add: number; heldBefore: number;
  pUsd: number | null; source: string | null;
  /** your break-even in USD before / after the order; null for a coin you don't hold yet */
  beBefore: number | null; beAfter: number | null;
  factor: number;
  /** the coin's own all-time high, when CoinGecko's top list has it */
  ownAth: { usd: number; day: string } | null;
}) {
  const moves = Math.abs(factor - 1) > 0.0005;
  const facts: Fact[] = [
    { label: 'You receive', value: <>{fmtAmount(add)} {sym}</>, sub: <>at {fmtUsdPrice(pUsd)}{source ? ` · ${source}` : ''}</> },
    {
      label: amount > 0 ? `${sym} held after order` : `${sym} held`, value: <>{fmtAmount(heldBefore + add)} {sym}</>,
      sub: amount > 0 ? (heldBefore > 0 ? <>now {fmtAmount(heldBefore)}</> : 'a new coin for you') : undefined,
    },
    heldBefore > 0
      ? { label: 'Break-even now → after order', value: beforeAfter(fmtUsdPrice(beBefore), fmtUsdPrice(beAfter)) }
      : { label: `${sym} break-even`, value: fmtUsdPrice(pUsd), sub: 'the buy price' },
  ];
  if (moves && pUsd != null) {
    facts.push({
      label: `${sym} price with the market`, value: fmtUsdPrice(pUsd * factor),
      sub: ownAth ? <>its own ATH {fmtUsdPrice(ownAth.usd)} ({fmtDate(ownAth.day)})</> : undefined,
    });
  }

  return (
    <div className="order-panel" aria-label="Order">
      <div className="op-head">
        <label className="field-label" htmlFor="afc-coin">Into</label>
        {picker}
      </div>
      <OrderFacts items={facts} />
    </div>
  );
}

/**
 * Altcoins only: every coin held plus an order into one coin, with all coins moving like the whole altcoin
 * market (its market cap back at its all-time high, +25 % above it, or a change you type in).
 */
export function AltForecast({ alts, priceNow, priceUsd, fx, market, live }: {
  alts: Position[]; priceNow: PriceNow; priceUsd: PriceUsd; fx: Fx; market: Market | null;
  /** live prices; a top-20 coin outside the ledger is under 'cg:' + its CoinGecko id */
  live: Record<string, Live> | null;
}) {
  const coins = useMemo(
    () => alts.filter((p) => priceNow(p.asset) > 0).map((p) => ({ p, value: p.held * priceNow(p.asset) })).sort((a, b) => b.value - a.value),
    [alts, priceNow],
  );
  const { slots, color: assetColor } = useMemo(() => coinPalette(alts, priceNow), [alts, priceNow]);
  // Coin picker: the 20 largest altcoins (no stablecoins) by market cap, the ones you hold marked; below them the
  // coins you hold outside the top 20. A top-20 coin from your ledger is picked by its symbol (your position),
  // any other by 'cg:' + its CoinGecko id.
  const topAlts = useTopAlts(20);
  const picker = useMemo(() => {
    const byGecko = new Map(coins.map((c) => [COINS[c.p.asset]?.gecko, c] as const));
    const top = (topAlts ?? []).map((t) => {
      const c = byGecko.get(t.id);
      return { t, key: c ? c.p.asset : `cg:${t.id}`, held: (c?.p.held ?? 0) > 0 };
    });
    const inTop = new Set(top.map((x) => x.key));
    const rest = coins.filter((c) => c.p.held > 0 && !inTop.has(c.p.asset)); // already sorted by value
    return { top, rest };
  }, [coins, topAlts]);
  const newCoins = useMemo(() => picker.top.filter((x) => x.key.startsWith('cg:')).map((x) => x.t), [picker]);
  const [amount, setAmount] = useState(() => niceAmount(400));
  const [coin, setCoin] = useState(() => coins[0]?.p.asset ?? '');
  const [scen, setScen] = useState<Scenario>('ath');
  const [customPct, setCustomPct] = useState(200);

  // "Per coin" opens by itself once you change an input, after a short calculating beat; while open, each change
  // dims it for that beat. Opening or closing it by hand still works.
  const [perCoinOpen, setPerCoinOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyTimer = useRef(0);
  useEffect(() => () => clearTimeout(busyTimer.current), []);
  const touched = () => {
    clearTimeout(busyTimer.current);
    setBusy(true);
    busyTimer.current = window.setTimeout(() => { setBusy(false); setPerCoinOpen(true); }, 450);
  };
  const onAmount = (v: number) => { setAmount(v); touched(); };
  const onCoin = (v: string) => { setCoin(v); touched(); };
  const onScen = (v: Scenario) => { setScen(v); touched(); };
  const onPct = (v: number) => { setCustomPct(v); touched(); };

  // Altcoin market cap without stablecoins (they don't move): now = the snapshot's last day, and its all-time high
  const alt = useMemo(() => {
    if (!market?.days.length) return null;
    const now = market.days[market.days.length - 1];
    const ath = market.days.reduce((m, d) => (d.altEx > m.altEx ? d : m), now);
    return { now, ath, age: marketAgeDays(market) };
  }, [market]);
  const athF = alt ? alt.ath.altEx / alt.now.altEx : 1;
  // The scenarios move the altcoin market cap as a whole, never a coin to its own all-time high: every coin gets
  // the same multiple, so the total doesn't depend on the coin you order into (see the strip under the controls).
  const athOn = alt ? ` (${fmtDate(alt.ath.day)})` : '';
  const scenarios: (ScenarioDef & { factor: number; goal: string })[] = [
    { key: 'today', label: 'Today', title: "Today's prices", when: "at today's prices", factor: 1, goal: '', usable: true },
    { key: 'ath', label: 'Back to ATH', title: 'The altcoin market cap back at its all-time high (not each coin at its own)', when: 'if the altcoin market cap returns to its all-time high', factor: athF, goal: `ATH${athOn}`, usable: alt != null },
    { key: 'ath25', label: 'ATH +25 %', title: 'The altcoin market cap 25 % above its all-time high', when: 'if the altcoin market cap climbs 25 % above its all-time high', factor: athF * 1.25, goal: 'ATH +25 %', usable: alt != null },
    { key: 'custom', label: 'Custom', title: 'A change of the altcoin market cap you type in, in %', when: `if the altcoin market cap rises ${fmtNum(customPct)} %`, factor: 1 + customPct / 100, goal: fmtPct(customPct, 0), usable: true },
  ];
  const active = scenarios.find((s) => s.key === scen && s.usable) ?? scenarios[0];
  const f = active.factor;

  // The coin ordered into: one from your ledger (key = its symbol) or a new one from the top 20 (key = 'cg:' + CoinGecko id).
  // A new coin's price is live (it rides along in the live-price call); until that call has it, the list's USD price
  // at today's rate. Without a price in the ledger currency it can't be picked.
  const freshPrice = (key: string, listUsd: number) => {
    const l = live?.[key];
    return l ? { usd: l.usd, fiat: l.fiat } : fx.now ? { usd: listUsd, fiat: listUsd * fx.now } : null;
  };
  const freshCoin = coin.startsWith('cg:') ? newCoins.find((t) => `cg:${t.id}` === coin) ?? null : null;
  const freshPx = freshCoin ? freshPrice(coin, freshCoin.usd) : null;
  const fresh = freshCoin && freshPx ? { ...freshCoin, usd: freshPx.usd, fiat: freshPx.fiat } : null;
  const own = fresh ? null : coins.find((c) => c.p.asset === coin) ?? coins[0];
  if (!own && !fresh) return null;
  const sym = fresh ? fresh.symbol : own!.p.asset;
  const pUsd = fresh ? fresh.usd : priceUsd(own!.p.asset);
  const coinPrice = fresh ? fresh.fiat : priceNow(own!.p.asset);
  const add = coinPrice > 0 ? amount / coinPrice : 0;
  const heldBefore = own?.p.held ?? 0;

  // Today's value per coin (an order into a coin you hold is part of that coin), grouped like the allocation bar
  const nowValue = (a: string) => (coins.find((c) => c.p.asset === a)?.value ?? 0) + (own && a === own.p.asset ? amount : 0);
  const held = coins.filter((c) => c.value > 0 || c.p.asset === own?.p.asset);
  const named = slots.filter((a) => a !== 'BTC' && held.some((c) => c.p.asset === a));
  const others = held.filter((c) => !named.includes(c.p.asset));
  const freshValue = fresh ? amount : 0;
  const baseline = held.reduce((s, c) => s + nowValue(c.p.asset), 0) + freshValue;
  const parts: Part[] = [
    ...named.map((a) => ({ key: a, v: nowValue(a) * f, color: assetColor(a), dark: darkInk(a) })),
    { key: `Other (${others.length})`, v: others.reduce((s, c) => s + nowValue(c.p.asset), 0) * f, color: 'var(--c-other)' },
    ...(fresh ? [{ key: `${sym} (new)`, v: freshValue * f, color: 'var(--c-new)' }] : []),
  ].filter((p) => p.v > 0);

  // the color of a coin's segment in the bar, for the per-coin table
  const colorOf = (a: string) => (named.includes(a) ? assetColor(a) : 'var(--c-other)');

  const p = own?.p;
  const beBefore = p && p.held > 0 ? fiatToUsdNow(p.costBasis / p.held, fx) : null;
  const beAfter = heldBefore + add > 0 ? fiatToUsdNow(((p?.costBasis ?? 0) + amount) / (heldBefore + add), fx) : null;
  const athRow = topAlts?.find((t) => t.id === (fresh ? fresh.id : COINS[sym]?.gecko));
  const ownAth = athRow?.ath && athRow.athDay ? { usd: athRow.ath, day: athRow.athDay } : null;
  const moves = Math.abs(f - 1) > 0.0005;

  return (
    <div className="card hero-main forecast">
      <div className="forecast-controls">
        <div>
          <label className="field-label" htmlFor="afc-amount">Money ready to order</label>
          <MoneyInput id="afc-amount" value={amount} onChange={onAmount} step={niceAmount(200)} />
        </div>
        <div>
          <span className="field-label">If the altcoin market cap</span>
          <ScenarioSeg scenarios={scenarios} active={active.key} onChange={onScen} />
        </div>
        {active.key === 'custom' && (
          <div>
            <label className="field-label" htmlFor="afc-pct">Altcoin market cap change</label>
            <MoneyInput id="afc-pct" value={customPct} onChange={onPct} step={25} unit="%" />
          </div>
        )}
      </div>

      {/* what the scenario means: one multiple for every coin, taken from the whole altcoin market */}
      <div className={`scen-explain${moves ? '' : ' flat'}`}>
        <span className="mult" aria-hidden="true">×{fmtNum(f, 2)}</span>
        {moves ? (
          <div>
            <b>Every altcoin moves like the whole altcoin market</b>
            {alt ? <> ({fmtCap(alt.now.altEx)} → {fmtCap(alt.now.altEx * f)}, {active.goal})</> : <> ({active.goal})</>}, not to its own ATH.
            <span className="scen-sub">
              The coin you order into changes only the mix, not the total.
              {alt && alt.age > 7 ? ` Market data is from ${fmtDate(alt.now.day)}.` : ''}
            </span>
          </div>
        ) : (
          <div><b>Today's prices</b></div>
        )}
      </div>

      <ForecastResult
        title={amount > 0 ? 'Altcoin value after this order' : 'Altcoin value'} when=""
        value={baseline * f} baseline={baseline} priceLine={null}
        parts={parts}
      >
        <OrderPanel
          picker={
            <select id="afc-coin" className="select-lg" value={fresh ? coin : own!.p.asset} onChange={(e) => onCoin(e.target.value)}>
              {picker.top.length > 0 ? (
                <>
                  <optgroup label="Top 20 altcoins by market cap (no stablecoins) · ✓ you hold">
                    {picker.top.map(({ t, key, held }) => (
                      <option key={key} value={key} disabled={key.startsWith('cg:') && !freshPrice(key, t.usd)}>
                        {held ? '✓' : ' '} #{t.rank} {t.symbol} · {t.name}
                      </option>
                    ))}
                  </optgroup>
                  {picker.rest.length > 0 && (
                    <optgroup label="──────── You also hold">
                      {picker.rest.map((c) => <option key={c.p.asset} value={c.p.asset}>✓ {c.p.asset} · {COINS[c.p.asset]?.name ?? c.p.asset}</option>)}
                    </optgroup>
                  )}
                </>
              ) : (
                // top 20 not loaded (yet, or CoinGecko unreachable): the coins from your ledger
                coins.map((c) => <option key={c.p.asset} value={c.p.asset}>{c.p.asset} · {COINS[c.p.asset]?.name ?? c.p.asset}</option>)
              )}
            </select>
          }
          sym={sym}
          amount={amount} add={add} heldBefore={heldBefore} pUsd={pUsd} source={fresh ? `#${fresh.rank}, CoinGecko` : null}
          beBefore={heldBefore > 0 ? beBefore : null} beAfter={heldBefore > 0 ? beAfter : null}
          factor={f} ownAth={ownAth}
        />
        <details className={`per-coin${busy ? ' busy' : ''}`} open={perCoinOpen} onToggle={(e) => setPerCoinOpen(e.currentTarget.open)}>
          <summary>
            Per coin
            {busy && <span className="calc" role="status"><i aria-hidden="true" />calculating…</span>}
          </summary>
          <div className="table-wrap">
            <table>
              <thead><tr><th className="l">Coin</th><th>Held</th><th>Price now</th><th>Price in scenario</th><th>Value now</th><th>Value in scenario</th></tr></thead>
              <tbody>
                {held.map((c) => {
                  const a = c.p.asset;
                  const u = priceUsd(a);
                  return (
                    <tr key={a}>
                      <td className="l"><i className="coin-dot" style={{ background: colorOf(a) }} />{a}{a === own?.p.asset && amount > 0 && <span className="muted"> + order</span>}</td>
                      <td>{fmtAmount(c.p.held + (a === own?.p.asset ? add : 0))}</td>
                      <td>{fmtUsdPrice(u)}</td>
                      <td>{fmtUsdPrice(u != null ? u * f : null)}</td>
                      <td>{fmtFiat(nowValue(a))}</td>
                      <td>{fmtFiat(nowValue(a) * f)}</td>
                    </tr>
                  );
                })}
                {fresh && (
                  <tr>
                    <td className="l"><i className="coin-dot" style={{ background: 'var(--c-new)' }} />{sym} <span className="muted">new</span></td>
                    <td>{fmtAmount(add)}</td>
                    <td>{fmtUsdPrice(fresh.usd)}</td>
                    <td>{fmtUsdPrice(fresh.usd * f)}</td>
                    <td>{fmtFiat(freshValue)}</td>
                    <td>{fmtFiat(freshValue * f)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </details>
      </ForecastResult>
    </div>
  );
}

// ---------------------------------------------------------------- whole market (Altcoins tab)
const pctChange = (a: number, b: number) => (a > 0 ? (b / a - 1) * 100 : null);

/** ▲ when BTC dominance rose over a span, ▼ when it fell (the altcoins gained share); blank when flat. */
function DomArrow({ from, to }: { from: number; to: number }) {
  const d = to - from;
  if (Math.abs(d) < 0.05) return <span className="dom-arrow" aria-hidden="true" />;
  const up = d > 0;
  return (
    <span className={`dom-arrow ${up ? 'up' : 'down'}`} title={`BTC dominance ${up ? 'rose' : 'fell'} by ${fmtNum(Math.abs(d), 1)} points${up ? '' : ': the altcoins gained share'}`}>
      {up ? '▲' : '▼'}
    </span>
  );
}

/** The bull and bear phases one by one: how BTC and the altcoins moved, and what you did in them. */
export function MarketCycles({ market, phases }: { market: Market; phases: Phase[] }) {
  const rows = useMemo(() => phases.map((ph) => {
    const a = marketAt(market.days, ph.from)!;
    const b = marketAt(market.days, ph.to)!;
    const alts = TRADES.filter((t) => t.asset !== 'BTC' && t.date >= ph.from && (ph.ongoing || t.date < ph.to));
    const sum = (side: Side) => alts.filter((t) => t.side === side).reduce((s, t) => s + (t.totalFiat ?? 0), 0);
    return { ph, a, b, days: daysBetween(ph.from, ph.to), bought: sum('buy'), sold: sum('sell') };
  }).reverse(), [market, phases]);
  const avg = (k: Phase['kind']) => {
    // complete phases only: not the running one, nor the first (it starts where the data starts)
    const done = rows.filter((r) => r.ph.kind === k && !r.ph.ongoing && r.ph.from !== market.days[0].day);
    return done.length ? Math.round(done.reduce((s, r) => s + r.days, 0) / done.length) : null;
  };
  const avgBull = avg('bull'), avgBear = avg('bear');
  return (
    <div className="card">
      <h3>Bull &amp; bear phases</h3>
      <div className="muted">
        A bear phase runs from a cycle top of BTC's market cap to the lowest point before the next top; a bull phase from that low to the next top.
        {avgBull && avgBear ? ` Complete phases lasted ${fmtNum(avgBull)} days (bull) and ${fmtNum(avgBear)} days (bear) on average.` : ''}
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th className="l">Phase</th><th className="l">From</th><th className="l">To</th><th>Days</th>
              <th title="Change of BTC's market cap over the phase (≈ its price change)">Bitcoin</th>
              <th title="Change of the market cap of everything but BTC and stablecoins">Altcoins</th>
              <th title="BTC share of the total market cap at the start → end of the phase">BTC dominance</th>
              <th title={`Your altcoin buys in this phase, ${cur()}`}>Your alt buys</th>
              <th title={`Your altcoin sells in this phase, ${cur()}`}>Your alt sells</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ ph, a, b, days, bought, sold }) => {
              const btc = pctChange(a.btc, b.btc), alt = pctChange(a.altEx, b.altEx);
              return (
                <tr key={ph.from}>
                  <td className="l"><PhaseChip phase={ph} /></td>
                  <td className="l">{fmtDate(ph.from)}</td>
                  <td className="l">{ph.ongoing ? <span className="muted">ongoing ({fmtDate(ph.to)})</span> : fmtDate(ph.to)}</td>
                  <td>{fmtNum(days)}</td>
                  <td className={tone(btc ?? 0)}>{fmtPct(btc, 0)}</td>
                  <td className={tone(alt ?? 0)}>{fmtPct(alt, 0)}</td>
                  <td>
                    {fmtNum(a.btcDom, 1)} → {fmtNum(b.btcDom, 1)} %
                    <DomArrow from={a.btcDom} to={b.btcDom} />
                  </td>
                  <td>{bought ? fmtFiat(bought) : ''}</td>
                  <td>{sold ? fmtFiat(sold) : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Year-end market cap, its change, and how it split between BTC and the altcoins. */
export function MarketByYear({ market, phases }: { market: Market; phases: Phase[] }) {
  const rows = useMemo(() => {
    type Day = Market['days'][number];
    const byYear = new Map<string, { first: Day; last: Day; minDom: number; maxDom: number }>();
    for (const d of market.days) {
      const y = d.day.slice(0, 4);
      const r = byYear.get(y);
      if (!r) byYear.set(y, { first: d, last: d, minDom: d.btcDom, maxDom: d.btcDom });
      else { r.last = d; r.minDom = Math.min(r.minDom, d.btcDom); r.maxDom = Math.max(r.maxDom, d.btcDom); }
    }
    const list = [...byYear.entries()];
    return list.map(([y, r], i) => {
      const prev = i > 0 ? list[i - 1][1].last : r.first; // the first year is partial: change since its first day
      // your altcoin year, as on the Bitcoin tab: more money into alt buys than out of alt sells, or the other way round
      const alts = TRADES.filter((t) => t.asset !== 'BTC' && t.date.startsWith(y));
      const sum = (side: Side) => alts.filter((t) => t.side === side).reduce((s, t) => s + (t.totalFiat ?? 0), 0);
      const fiatIn = sum('buy'), fiatOut = sum('sell');
      const held = new Map<string, number>(); // altcoins held at that year end
      for (const t of TRADES) if (t.asset !== 'BTC' && t.date <= r.last.day) held.set(t.asset, (held.get(t.asset) ?? 0) + t.amount);
      const kind = yearKind(fiatIn, fiatOut, [...held.values()].some((n) => n > 1e-9));
      return { y, ...r, kind, total: pctChange(prev.total, r.last.total), alt: pctChange(prev.altEx, r.last.altEx), btc: pctChange(prev.btc, r.last.btc) };
    });
  }, [market]);
  const firstDay = market.days[0].day;
  const lastDay = market.days[market.days.length - 1].day;
  return (
    <div className="card">
      <h3>Crypto market by year</h3>
      <div className="muted">Year-end values (the running year: {fmtDate(lastDay)}), changes vs. the previous year end. Data start {fmtDate(firstDay)}.</div>
      <div className="muted">
        Your year in altcoins: <YearKindLegend />
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th className="l">Year</th><th className="l">Market</th><th className="l" title={`Your altcoin buys vs. sells in ${cur()} that year`}>Your year</th>
              <th>Total market cap</th><th>Change</th>
              <th title="Change of BTC's market cap">Bitcoin</th><th title="Change of the market cap of everything but BTC and stablecoins">Altcoins</th>
              <th>BTC dominance</th><th title="100 % − BTC dominance (stablecoins included)">Altcoin share</th>
              <th title="Lowest and highest BTC dominance during the year">Dominance range</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.y}>
                <td className="l">{r.y}{r.last.day === lastDay && <span className="muted"> so far</span>}</td>
                <td className="l"><PhaseSplit parts={phaseSplit(phases, r.first.day, r.last.day)} /></td>
                <td className="l"><YearKindPill kind={r.kind} /></td>
                <td>{fmtCap(r.last.total)}</td>
                <td className={tone(r.total ?? 0)}>{fmtPct(r.total, 0)}</td>
                <td className={tone(r.btc ?? 0)}>{fmtPct(r.btc, 0)}</td>
                <td className={tone(r.alt ?? 0)}>{fmtPct(r.alt, 0)}</td>
                <td>{fmtNum(r.last.btcDom, 1)} %</td>
                <td>{fmtNum(100 - r.last.btcDom, 1)} %</td>
                <td className="muted">{fmtNum(r.minDom, 0)}–{fmtNum(r.maxDom, 0)} %</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- trades table
/** Ledger table: `scope` 'btc' is locked to BTC, 'alts' lists only altcoins. */
export function TradesTable({ scope, priceUsd, fx, phases }: { scope: 'btc' | 'alts'; priceUsd: PriceUsd; fx: Fx; phases: Phase[] | null }) {
  const [asset, setAsset] = useState(scope === 'btc' ? 'BTC' : 'alts');
  // Sides shown as toggle pills above the table; fees are hidden by default in the BTC ledger.
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(scope === 'btc' ? ['fee'] : []));
  const toggleSide = (s: string) => setHidden((h) => { const n = new Set(h); if (n.has(s)) n.delete(s); else n.add(s); return n; });
  const [exchange, setExchange] = useState('all');
  const [year, setYear] = useState('all');
  const [desc, setDesc] = useState(true);

  const assets = [...new Set(TRADES.map((t) => t.asset))].filter((a) => a !== 'BTC');
  const pool = TRADES.filter((t) => (asset === 'alts' ? t.asset !== 'BTC' : t.asset === asset));
  const exchanges = [...new Set(pool.map((t) => t.exchange))].sort();
  const yearsList = [...new Set(pool.map((t) => t.date.slice(0, 4)))].sort().reverse();
  const base = pool.filter((t) => (exchange === 'all' || t.exchange === exchange) && (year === 'all' || t.date.startsWith(year)));
  const sideCounts = Object.keys(SIDE_LABEL)
    .map((s) => [s, base.filter((t) => t.side === s).length] as const)
    .filter(([, n]) => n > 0);
  const rows = base.filter((t) => !hidden.has(t.side));
  const shown = desc ? [...rows].reverse() : rows;
  const sumFiat = (s: string) => rows.filter((t) => t.side === s).reduce((a, t) => a + (t.totalFiat ?? 0), 0);
  const sumAmt = rows.reduce((a, t) => a + t.amount, 0);
  const single = asset !== 'alts';

  return (
    <div className="card">
      <div className="chart-top">
        <div>
          <h3>{scope === 'btc' ? 'Bitcoin ledger' : 'Altcoin ledger'}</h3>
          <div className="muted">{rows.length} rows{base.length > rows.length ? ` (${base.length - rows.length} hidden)` : ''} · bought {fmtFiat(sumFiat('buy'))} · sold {fmtFiat(sumFiat('sell'))}{single ? ` · net ${asset === 'BTC' ? fmtBtc(sumAmt) : `${fmtAmount(sumAmt)} ${asset}`}` : ''}</div>
        </div>
        <div className="spacer" />
        <div className="controls">
          {scope === 'alts' && (
            <select value={asset} onChange={(e) => { setAsset(e.target.value); setExchange('all'); setYear('all'); }} aria-label="Coin">
              <option value="alts">All altcoins</option>
              {assets.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          )}
          <select value={exchange} onChange={(e) => setExchange(e.target.value)} aria-label="Exchange">
            <option value="all">All exchanges</option>
            {exchanges.map((x) => <option key={x}>{x}</option>)}
          </select>
          <select value={year} onChange={(e) => setYear(e.target.value)} aria-label="Year">
            <option value="all">All years</option>
            {yearsList.map((y) => <option key={y}>{y}</option>)}
          </select>
        </div>
      </div>
      <div className="pill-filter" role="group" aria-label="Show rows by side">
        {sideCounts.map(([s, n]) => (
          <button key={s} type="button" className={`pill ${s}`} aria-pressed={!hidden.has(s)} onClick={() => toggleSide(s)}
            title={hidden.has(s) ? `Show ${SIDE_LABEL[s as Side].toLowerCase()} rows` : `Hide ${SIDE_LABEL[s as Side].toLowerCase()} rows`}>
            {SIDE_LABEL[s as Side]}<span className="pill-n">{n}</span>
          </button>
        ))}
      </div>
      <div className="table-wrap scroll-y">
        <table>
          <thead>
            <tr>
              <th className="l" style={{ cursor: 'pointer' }} onClick={() => setDesc(!desc)}>Date {desc ? '↓' : '↑'}</th>
              {phases && <th className="l" title="Bull or bear phase of the market cycle on the trade day">Market</th>}
              {scope === 'alts' && <th className="l">Coin</th>}<th className="l">Side</th><th>Amount</th>
              <th title="Price per coin in USD, at the trade day's USD rate">Price</th><th>Total</th>
              <th title="How the coin's USD price moved from the trade to today">Since</th>
              <th className="l">Exchange</th><th className="l">Note</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((t, i) => {
              const usd = tradeUsd(t, fx);
              const now = priceUsd(t.asset);
              const since = usd && now ? (now / usd - 1) * 100 : null;
              return (
                <tr key={i}>
                  <td className="l">{t.date}</td>
                  {phases && <td className="l"><PhaseChip phase={phaseAt(phases, t.date)} /></td>}
                  {scope === 'alts' && <td className="l">{t.asset}</td>}
                  <td className="l"><span className={`pill ${t.side}`}>{SIDE_LABEL[t.side]}</span></td>
                  <td>{t.asset === 'BTC' ? fmtBtc(t.amount) : fmtAmount(t.amount)}</td>
                  <td>{fmtUsdPrice(usd)}</td>
                  <td>{t.totalFiat != null ? fmtFiat(t.totalFiat) : '—'}</td>
                  <td className={since == null || t.side !== 'buy' ? 'muted' : tone(since)}>{since == null ? '' : fmtPct(since, 0)}</td>
                  <td className="l">{t.exchange}</td>
                  <td className="l note-cell" title={t.note}>{t.note}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
