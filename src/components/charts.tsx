import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AreaSeries, LineSeries, LineStyle, LineType, PriceScaleMode, createChart, createSeriesMarkers,
  type IChartApi, type IChartApiBase, type IPrimitivePaneRenderer, type IPrimitivePaneView, type ISeriesApi,
  type ISeriesPrimitive, type Logical, type MouseEventParams, type SeriesAttachedParameter, type SeriesMarker,
  type Time, type UTCTimestamp,
} from 'lightweight-charts';
import { TRADES, type Trade, dailyLedger, today, SIDE_LABEL } from '../lib/portfolio';
import { priceLookup, tradeUsd, type Fx, type History } from '../lib/prices';
import { PHASE_LABEL, phaseAt, type Market, type Phase } from '../lib/market';
import { CONFIG, cur } from '../lib/config';
import { fmtBtc, fmtCompactFiat, fmtCompactUsd, fmtFiat, fmtDate, fmtNum, fmtSignedFiat, fmtUsd } from '../lib/format';

// ---------------------------------------------------------------- shared
const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const rgba = (hex: string, a: number) => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};
const toTime = (day: string) => (Date.parse(day + 'T00:00:00Z') / 1000) as UTCTimestamp;
const fromTime = (t: Time) => new Date((t as number) * 1000).toISOString().slice(0, 10);

/** Creates a chart sized to its container right away (so setVisibleRange works immediately) and keeps it sized. */
function mountChart(el: HTMLDivElement, axis: (v: number) => string) {
  const chart = createChart(el, { ...baseOptions(axis), width: el.clientWidth, height: el.clientHeight });
  const ro = new ResizeObserver(() => chart.resize(el.clientWidth, el.clientHeight));
  ro.observe(el);
  return { chart, dispose: () => { ro.disconnect(); chart.remove(); } };
}

function baseOptions(axis: (v: number) => string) {
  return {
    layout: {
      background: { color: 'transparent' },
      textColor: css('--text-2'),
      fontFamily: css('--font'),
      fontSize: 12,
    },
    grid: { vertLines: { visible: false }, horzLines: { color: css('--grid') } },
    rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.08, bottom: 0.06 } },
    timeScale: { borderColor: css('--axis'), timeVisible: false, minBarSpacing: 0.05 },
    crosshair: {
      vertLine: { color: css('--axis'), labelBackgroundColor: css('--text-2') },
      horzLine: { color: css('--axis'), labelBackgroundColor: css('--text-2') },
    },
    localization: { locale: CONFIG.locale ?? navigator.language, priceFormatter: axis },
    handleScroll: { vertTouchDrag: false },
  } as const;
}

type Range = '1Y' | '3Y' | '5Y' | 'All';
const RANGES: Range[] = ['1Y', '3Y', '5Y', 'All'];

function setRange(chart: IChartApi, range: Range, first: string) {
  const years = range === 'All' ? null : Number(range[0]);
  const from = years ? new Date(Date.now() - years * 365.25 * 86_400_000).toISOString().slice(0, 10) : first;
  chart.timeScale().setVisibleRange({ from: toTime(from < first ? first : from), to: toTime(today()) });
}

function Seg<T extends string>({ value, options, onChange, label }: {
  value: T; options: readonly T[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o} aria-pressed={o === value} onClick={() => onChange(o)}>{o}</button>
      ))}
    </div>
  );
}

/**
 * Full screen for a chart card: the browser's own full screen where the element supports it, plus a fixed overlay
 * class that does the same job where it doesn't (iPhone Safari). Esc, the button or leaving full screen closes it.
 * The chart follows by itself: mountChart's ResizeObserver sees the bigger box.
 */
function useFullscreen() {
  const ref = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!full) return;
    const el = ref.current;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFull(false); };
    // leaving native full screen (Esc, swipe, the browser's own UI) closes the overlay too
    const onChange = () => { if (!document.fullscreenElement) setFull(false); };
    addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onChange);
    document.documentElement.classList.add('no-scroll');
    if (el?.requestFullscreen && !document.fullscreenElement) {
      el.requestFullscreen({ navigationUI: 'hide' })
        .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('landscape').catch(() => {}))
        .catch(() => { /* the overlay alone */ });
    }
    return () => {
      removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onChange);
      document.documentElement.classList.remove('no-scroll');
      if (document.fullscreenElement === el) document.exitFullscreen().catch(() => {});
      (screen.orientation as ScreenOrientation & { unlock?: () => void })?.unlock?.();
    };
  }, [full]);
  return { ref, full, toggle: () => setFull((f) => !f) };
}

function FullscreenButton({ full, onClick }: { full: boolean; onClick: () => void }) {
  return (
    <button type="button" className="icon-btn fs-btn" onClick={onClick} aria-pressed={full}
      title={full ? 'Exit full screen (Esc)' : 'Full screen'} aria-label={full ? 'Exit full screen' : 'Show chart full screen'}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d={full ? 'M6 1v5H1M10 1v5h5M6 15v-5H1M10 15v-5h5' : 'M1 6V1h5M15 6V1h-5M1 10v5h5M15 10v5h-5'} />
      </svg>
    </button>
  );
}

function positionTooltip(el: HTMLDivElement, box: HTMLDivElement, p: MouseEventParams) {
  if (!p.point || !p.time) { el.style.display = 'none'; return false; }
  el.style.display = 'block';
  const w = el.offsetWidth, h = el.offsetHeight, W = box.clientWidth;
  let x = p.point.x + 16;
  if (x + w > W) x = p.point.x - w - 16;
  el.style.left = Math.max(0, x) + 'px';
  el.style.top = Math.max(0, Math.min(p.point.y - h / 2, box.clientHeight - h)) + 'px';
  return true;
}

// ---------------------------------------------------------------- bull / bear bands
/**
 * Shades the chart background by market phase (bull / bear), with a small label at the top of each band.
 * Attached to a series; bands are cut to the series' first..last day and an ongoing phase runs to the right edge.
 */
class PhaseBands implements ISeriesPrimitive<Time> {
  private chart: IChartApiBase<Time> | null = null;
  private readonly views: IPrimitivePaneView[];
  private readonly colors = { bull: css('--bull'), bear: css('--bear'), text: css('--text-3'), font: css('--font') };

  constructor(private phases: Phase[], private first: string, private last: string) {
    const renderer: IPrimitivePaneRenderer = { draw: (t) => this.draw(t) };
    this.views = [{ zOrder: () => 'bottom', renderer: () => renderer }];
  }
  attached({ chart }: SeriesAttachedParameter<Time>) { this.chart = chart; }
  detached() { this.chart = null; }
  paneViews() { return this.views; }

  private draw(target: Parameters<IPrimitivePaneRenderer['draw']>[0]) {
    const ts = this.chart?.timeScale();
    if (!ts) return;
    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const x = (day: string, ongoing = false): number | null => {
        if (day <= this.first) return 0;
        if (ongoing || day > this.last) return mediaSize.width;
        const t = toTime(day);
        const c = ts.timeToCoordinate(t);
        if (c != null) return c;
        const i = ts.timeToIndex(t, true); // a day missing from the data: its nearest neighbour
        return i == null ? null : ts.logicalToCoordinate(i as unknown as Logical);
      };
      ctx.font = `600 11px ${this.colors.font}`;
      ctx.textBaseline = 'top';
      for (const p of this.phases) {
        if (p.to < this.first || p.from > this.last) continue;
        const a = x(p.from), b = x(p.to, p.ongoing);
        if (a == null || b == null) continue;
        const l = Math.max(0, a), r = Math.min(mediaSize.width, b);
        if (r - l < 1) continue;
        ctx.fillStyle = this.colors[p.kind];
        ctx.fillRect(l, 0, r - l, mediaSize.height);
        const label = PHASE_LABEL[p.kind];
        if (r - l > ctx.measureText(label).width + 12) {
          ctx.fillStyle = this.colors.text;
          ctx.fillText(label, l + 6, 6);
        }
      }
    });
  }
}

function attachPhases(series: { attachPrimitive(p: ISeriesPrimitive<Time>): void }, phases: Phase[] | null | undefined, data: { time: Time }[]) {
  if (!phases?.length || !data.length) return;
  series.attachPrimitive(new PhaseBands(phases, fromTime(data[0].time), fromTime(data[data.length - 1].time)));
}

/** Legend keys for the bands. */
export function PhaseKeys() {
  return (
    <>
      <span className="key"><i className="band bull" /> bull market</span>
      <span className="key"><i className="band bear" /> bear market</span>
    </>
  );
}

/** Tooltip line naming the phase of a day. */
const phaseRow = (phases: Phase[] | null | undefined, day: string) => {
  const p = phases ? phaseAt(phases, day) : null;
  return p ? `<div class="t-row t-phase"><span><i class="band ${p.kind}"></i>${PHASE_LABEL[p.kind]} market</span><span>${p.ongoing ? 'since' : 'from'} ${fmtDate(p.from)}</span></div>` : '';
};

const tradesByDay = (asset: string) => {
  const m = new Map<string, Trade[]>();
  for (const t of TRADES) if (t.asset === asset) m.set(t.date, [...(m.get(t.date) ?? []), t]);
  return m;
};

// ---------------------------------------------------------------- BTC price chart (USD)
/** BTC/USD with every trade. `avgBuy` and `breakEven` are USD per BTC (null while no USD rate is known). */
export function PriceChart({ history, livePrice, avgBuy, breakEven, fx, phases, theme, active = true }: {
  history: History | null; livePrice: number | null; avgBuy: number | null; breakEven: number | null; fx: Fx; theme: string;
  /** bull / bear phases shaded behind the line; null until the market history is loaded */
  phases: Phase[] | null;
  /** false while the chart's tab is hidden: a display:none box has no size, so the chart waits until it is shown */
  active?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const [range, setR] = useState<Range>('All');
  const [scale, setScale] = useState<'Log' | 'Linear'>('Log');
  const fs = useFullscreen();
  const first = TRADES.find((t) => t.asset === 'BTC')!.date;

  const data = useMemo(() => {
    if (!history) return [];
    const m = history.usd.BTC ?? {};
    const pts = Object.keys(m).sort().filter((d) => d >= first).map((d) => ({ time: toTime(d), value: m[d] }));
    if (livePrice && pts.length) {
      const t = toTime(today());
      if (pts[pts.length - 1].time === t) pts[pts.length - 1] = { time: t, value: livePrice };
      else pts.push({ time: t, value: livePrice });
    }
    return pts;
  }, [history, livePrice, first]);

  useEffect(() => {
    if (!box.current || !data.length || !active) return;
    const { chart, dispose } = mountChart(box.current, fmtCompactUsd);
    chartRef.current = chart;
    const series = chart.addSeries(LineSeries, {
      color: css('--btc'), lineWidth: 2, priceLineVisible: false, lastValueVisible: true,
      crosshairMarkerRadius: 4, crosshairMarkerBorderColor: css('--surface'), crosshairMarkerBorderWidth: 2,
    });
    seriesRef.current = series;
    series.setData(data);
    attachPhases(series, phases, data);
    if (avgBuy) series.createPriceLine({ price: avgBuy, color: css('--text-3'), lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: 'avg buy' });
    if (breakEven) series.createPriceLine({ price: breakEven, color: css('--text'), lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: 'break-even' });

    const days = new Set(data.map((p) => p.time));
    const markers: SeriesMarker<Time>[] = [];
    for (const t of TRADES) {
      if (t.asset !== 'BTC' || t.side === 'fee' || !days.has(toTime(t.date))) continue; // fees: tooltip only, not a sell arrow
      const out = t.amount < 0;
      markers.push({
        time: toTime(t.date),
        position: out ? 'aboveBar' : 'belowBar',
        shape: out ? 'arrowDown' : t.side === 'buy' ? 'arrowUp' : 'circle',
        color: out ? css('--sell') : t.side === 'buy' ? css('--buy') : css('--free'),
        size: out ? 1.4 : 0.8,
      });
    }
    createSeriesMarkers(series, markers);

    const byDay = tradesByDay('BTC');
    chart.subscribeCrosshairMove((p) => {
      if (!tip.current || !box.current) return;
      const v = p.seriesData.get(series) as { value: number } | undefined;
      if (!v || !p.time) { tip.current.style.display = 'none'; return; }
      const day = fromTime(p.time);
      const tr = byDay.get(day) ?? [];
      tip.current.innerHTML =
        `<div class="t-date">${fmtDate(day)}</div>` +
        `<div class="t-row"><span>BTC</span><span>${fmtUsd(v.value)}</span></div>` +
        phaseRow(phases, day) +
        tr.map((t) => `<div class="t-row t-trade"><span>${SIDE_LABEL[t.side]} ${fmtBtc(Math.abs(t.amount))}</span><span>${t.priceFiat ? fmtUsd(tradeUsd(t, fx)) : t.exchange}</span></div>`).join('');
      positionTooltip(tip.current, box.current, p);
    });
    return () => { dispose(); chartRef.current = null; };
  }, [data, avgBuy, breakEven, fx, phases, theme, active]);

  useEffect(() => {
    const c = chartRef.current;
    if (!c) return;
    c.priceScale('right').applyOptions({ mode: scale === 'Log' ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal });
    setRange(c, range, first);
  }, [range, scale, data, phases, theme, first, active]); // phases: the chart is re-created when they arrive

  return (
    <div className={`card chart-card${fs.full ? ' is-full' : ''}`} ref={fs.ref}>
      <div className="chart-top">
        <div>
          <h3>BTC price in USD with every trade</h3>
          <div className="legend">
            <span className="key" style={{ color: 'var(--btc)' }}><i /> <span style={{ color: 'var(--text-2)' }}>BTC/USD daily close</span></span>
            <span className="key"><i className="tri-up" /> buy</span>
            <span className="key"><i className="tri-down" /> sell</span>
            <span className="key" style={{ color: 'var(--free)' }}><i className="dot" /> <span style={{ color: 'var(--text-2)' }}>income / unrecorded</span></span>
            {avgBuy != null && <span className="key" style={{ color: 'var(--text-3)' }} title={`Each buy's ${cur()} cost at that day's USD/${cur()} rate ÷ BTC bought`}><i className="dash" /> avg buy {fmtUsd(avgBuy)}</span>}
            {breakEven != null && <span className="key" style={{ color: 'var(--text)' }} title={`Cost basis ÷ BTC held, at today's USD/${cur()} rate: above this line your BTC is in profit in ${cur()}`}><i className="dash" /> <span style={{ color: 'var(--text-2)' }}>break-even {fmtUsd(breakEven)}</span></span>}
            {phases && <PhaseKeys />}
          </div>
        </div>
        <div className="spacer" />
        <div className="controls">
          <Seg label="Scale" value={scale} options={['Log', 'Linear'] as const} onChange={setScale} />
          <Seg label="Range" value={range} options={RANGES} onChange={setR} />
          <FullscreenButton full={fs.full} onClick={fs.toggle} />
        </div>
      </div>
      <div className="chart" ref={box}>
        {!data.length && <div className="muted" style={{ padding: 20 }}>Loading price history…</div>}
        <div className="tooltip" ref={tip} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- value vs invested
/** Bitcoin only: what the BTC held was worth each day vs. the money put in minus the money taken out. */
export function ValueChart({ history, live, phases, theme, active = true }: {
  history: History | null; live: Record<string, { fiat: number }> | null; phases: Phase[] | null; theme: string; active?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const [range, setR] = useState<Range>('All');
  const fs = useFullscreen();
  const first = TRADES.find((t) => t.asset === 'BTC')!.date;

  const series = useMemo(() => {
    if (!history) return null;
    const rows = dailyLedger(['BTC'], first, today());
    const px = priceLookup(history, 'BTC');
    const t0 = today();
    const value = rows.map((r) => ({
      time: toTime(r.day),
      value: r.held.BTC * (r.day === t0 && live?.BTC ? live.BTC.fiat : px(r.day)),
    }));
    const invested = rows.map((r) => ({ time: toTime(r.day), value: r.invested }));
    return { value, invested };
  }, [history, live, first]);

  useEffect(() => {
    if (!box.current || !series || !active) return;
    const { chart, dispose } = mountChart(box.current, fmtCompactFiat);
    chartRef.current = chart;
    const btc = css('--btc');
    const area = chart.addSeries(AreaSeries, {
      lineColor: btc, lineWidth: 2, topColor: rgba(btc, 0.22),
      bottomColor: rgba(btc, 0.02), priceLineVisible: false,
      crosshairMarkerBorderColor: css('--surface'), crosshairMarkerBorderWidth: 2, crosshairMarkerRadius: 4,
    });
    area.setData(series.value);
    attachPhases(area, phases, series.value);
    const inv = chart.addSeries(LineSeries, {
      color: css('--invested'), lineWidth: 2, lineType: LineType.WithSteps, priceLineVisible: false,
      crosshairMarkerBorderColor: css('--surface'), crosshairMarkerBorderWidth: 2, crosshairMarkerRadius: 4,
    });
    inv.setData(series.invested);
    chart.subscribeCrosshairMove((p) => {
      if (!tip.current || !box.current) return;
      const v = p.seriesData.get(area) as { value: number } | undefined;
      const i = p.seriesData.get(inv) as { value: number } | undefined;
      if (!v || !i || !p.time) { tip.current.style.display = 'none'; return; }
      const pl = v.value - i.value;
      tip.current.innerHTML =
        `<div class="t-date">${fmtDate(fromTime(p.time))}</div>` +
        `<div class="t-row"><span>Value</span><span>${fmtFiat(v.value)}</span></div>` +
        `<div class="t-row"><span>Net invested</span><span>${fmtFiat(i.value)}</span></div>` +
        `<div class="t-row t-trade"><span>P/L</span><span class="${pl >= 0 ? 'pos' : 'neg'}">${fmtSignedFiat(pl)}</span></div>` +
        phaseRow(phases, fromTime(p.time));
      positionTooltip(tip.current, box.current, p);
    });
    return () => { dispose(); chartRef.current = null; };
  }, [series, phases, theme, active]);

  useEffect(() => { if (chartRef.current) setRange(chartRef.current, range, first); }, [range, series, phases, theme, first, active]);

  return (
    <div className={`card chart-card${fs.full ? ' is-full' : ''}`} ref={fs.ref}>
      <div className="chart-top">
        <div>
          <h3>Bitcoin value vs. net invested</h3>
          <div className="legend">
            <span className="key" style={{ color: 'var(--btc)' }}><i /> <span style={{ color: 'var(--text-2)' }}>market value</span></span>
            <span className="key" style={{ color: 'var(--invested)' }}><i /> <span style={{ color: 'var(--text-2)' }}>net invested (buys − sell proceeds)</span></span>
            {phases && <PhaseKeys />}
          </div>
        </div>
        <div className="spacer" />
        <div className="controls">
          <Seg label="Range" value={range} options={RANGES} onChange={setR} />
          <FullscreenButton full={fs.full} onClick={fs.toggle} />
        </div>
      </div>
      <div className="chart small" ref={box}>
        {!series && <div className="muted" style={{ padding: 20 }}>Loading price history…</div>}
        <div className="tooltip" ref={tip} />
      </div>
      <div className="chart-note">
        Net invested = BTC buys − BTC sell proceeds; below zero, more {cur()} has come out than went in.
        Recomputed from the ledger × daily close.
      </div>
    </div>
  );
}


// ---------------------------------------------------------------- whole-market charts (Altcoins tab)
interface LineSpec {
  key: string;
  label: string;
  color: string; // CSS variable name, e.g. '--s1'
  width?: 1 | 2;
  points: { time: UTCTimestamp; value: number }[];
}

/** Several lines on one shared axis, with phase bands, a crosshair tooltip and range / scale controls. */
function MarketLines({ title, lines, axis, value, logDefault, fixed, phases, note, theme, active }: {
  title: string; lines: LineSpec[]; axis: (v: number) => string; value: (v: number) => string;
  /** offer Log / Linear and start in log */
  logDefault?: boolean;
  /** fixed axis range (dominance: 0..100 %) */
  fixed?: [number, number];
  phases: Phase[]; note: React.ReactNode; theme: string; active: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const [range, setR] = useState<Range>('All');
  const [scale, setScale] = useState<'Log' | 'Linear'>(logDefault ? 'Log' : 'Linear');
  const fs = useFullscreen();
  const first = lines[0]?.points[0] ? fromTime(lines[0].points[0].time) : today();

  useEffect(() => {
    if (!box.current || !lines.length || !active) return;
    const { chart, dispose } = mountChart(box.current, axis);
    chartRef.current = chart;
    const made = lines.map((l, k) => {
      const s = chart.addSeries(LineSeries, {
        color: css(l.color), lineWidth: l.width ?? 2, priceLineVisible: false, lastValueVisible: true,
        crosshairMarkerRadius: 4, crosshairMarkerBorderColor: css('--surface'), crosshairMarkerBorderWidth: 2,
        ...(fixed ? { autoscaleInfoProvider: () => ({ priceRange: { minValue: fixed[0], maxValue: fixed[1] } }) } : {}),
      });
      s.setData(l.points);
      if (k === 0) attachPhases(s, phases, l.points);
      return s;
    });
    chart.subscribeCrosshairMove((p) => {
      if (!tip.current || !box.current) return;
      if (!p.time) { tip.current.style.display = 'none'; return; }
      const rows = lines.map((l, k) => {
        const v = p.seriesData.get(made[k]) as { value: number } | undefined;
        return v ? `<div class="t-row"><span><i class="sw" style="background:var(${l.color})"></i>${l.label}</span><span>${value(v.value)}</span></div>` : '';
      }).join('');
      if (!rows) { tip.current.style.display = 'none'; return; }
      const day = fromTime(p.time);
      tip.current.innerHTML = `<div class="t-date">${fmtDate(day)}</div>${rows}${phaseRow(phases, day)}`;
      positionTooltip(tip.current, box.current, p);
    });
    return () => { dispose(); chartRef.current = null; };
  }, [lines, axis, value, fixed, phases, theme, active]);

  useEffect(() => {
    const c = chartRef.current;
    if (!c) return;
    c.priceScale('right').applyOptions({ mode: scale === 'Log' ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal });
    setRange(c, range, first);
  }, [range, scale, lines, theme, first, active]);

  return (
    <div className={`card chart-card${fs.full ? ' is-full' : ''}`} ref={fs.ref}>
      <div className="chart-top">
        <div>
          <h3>{title}</h3>
          <div className="legend">
            {lines.map((l) => (
              <span key={l.key} className="key" style={{ color: `var(${l.color})` }}><i /> <span style={{ color: 'var(--text-2)' }}>{l.label}</span></span>
            ))}
            <PhaseKeys />
          </div>
        </div>
        <div className="spacer" />
        <div className="controls">
          {logDefault && <Seg label="Scale" value={scale} options={['Log', 'Linear'] as const} onChange={setScale} />}
          <Seg label="Range" value={range} options={RANGES} onChange={setR} />
          <FullscreenButton full={fs.full} onClick={fs.toggle} />
        </div>
      </div>
      <div className="chart small" ref={box}>
        <div className="tooltip" ref={tip} />
      </div>
      <div className="chart-note">{note}</div>
    </div>
  );
}

const fmtBigUsd = (v: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2 }).format(v);
const fmtShare = (v: number) => `${fmtNum(v, 1)} %`;
const fmtShareAxis = (v: number) => `${fmtNum(v, 0)} %`;
const DOM_RANGE: [number, number] = [0, 100];

/** Total crypto market cap, BTC and everything else, in USD. */
export function MarketCapChart({ market, phases, theme, active }: { market: Market; phases: Phase[]; theme: string; active: boolean }) {
  const lines = useMemo<LineSpec[]>(() => {
    const pick = (f: (d: Market['days'][number]) => number) => market.days.map((d) => ({ time: toTime(d.day), value: f(d) }));
    return [
      { key: 'total', label: 'Total market', color: '--text-2', width: 1, points: pick((d) => d.total) },
      { key: 'btc', label: 'Bitcoin', color: '--btc', points: pick((d) => d.btc) },
      { key: 'alt', label: 'Altcoins', color: '--alt', points: pick((d) => d.alt) },
    ];
  }, [market]);
  return (
    <MarketLines
      title="Crypto market cap in USD" lines={lines} axis={fmtCompactUsd} value={fmtBigUsd} logDefault
      phases={phases} theme={theme} active={active}
      note={<>Altcoins = everything but BTC, stablecoins included (as CoinMarketCap counts them). Daily, {market.source}, through {fmtDate(market.days[market.days.length - 1].day)}.</>}
    />
  );
}

/** BTC dominance vs. the altcoins' share of the total market cap (plus ETH where the source has it). */
export function DominanceChart({ market, phases, theme, active }: { market: Market; phases: Phase[]; theme: string; active: boolean }) {
  const lines = useMemo<LineSpec[]>(() => [
    { key: 'btc', label: 'BTC', color: '--btc', points: market.days.map((d) => ({ time: toTime(d.day), value: d.btcDom })) },
    { key: 'alt', label: 'Altcoins', color: '--alt', points: market.days.map((d) => ({ time: toTime(d.day), value: 100 - d.btcDom })) },
    {
      key: 'eth', label: 'ETH', color: '--c-eth', width: 1,
      points: market.days.filter((d) => d.ethDom != null).map((d) => ({ time: toTime(d.day), value: d.ethDom! })),
    },
  ], [market]);
  const ethFrom = market.days.find((d) => d.ethDom != null)?.day;
  return (
    <MarketLines
      title="BTC vs. altcoin dominance" lines={lines} axis={fmtShareAxis} value={fmtShare} fixed={DOM_RANGE}
      phases={phases} theme={theme} active={active}
      note={<>Share of the total crypto market cap; altcoins = 100 % − BTC (stablecoins included), ETH is part of them. Above 50 % the altcoins outweigh Bitcoin.{ethFrom ? ` ETH is reported from ${fmtDate(ethFrom)}.` : ''}</>}
    />
  );
}
