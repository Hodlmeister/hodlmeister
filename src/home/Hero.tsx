import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import type { Position } from '../lib/portfolio';
import { fmtFiat, fmtPct, fmtSignedFiat, tone } from '../lib/format';
import type { PriceNow } from '../components/sections';

/**
 * Home hero: the whole crypto portfolio as one number that counts up on arrival, the all-time result under it
 * and the Bitcoin / altcoin mix. The 3D scene behind it does the rest.
 */

const EASE = [0.22, 1, 0.36, 1] as const;
const COUNT_MS = 1600;
const rise = (delay: number) => ({
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.8, ease: EASE, delay },
});
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const touchFirst = () => matchMedia('(hover: none)').matches;

export function PortfolioHero({ btc, alts, priceNow, active }: {
  btc: Position; alts: Position[]; priceNow: PriceNow;
  /** false while the tab is hidden: the counter loop stops */
  active: boolean;
}) {
  const btcValue = btc.held * priceNow('BTC');
  const altRows = alts.map((p) => ({ asset: p.asset, v: p.held * priceNow(p.asset) })).filter((x) => x.v > 0);
  const altValue = altRows.reduce((s, x) => s + x.v, 0);
  const total = btcValue + altValue;
  const all = [btc, ...alts];
  const allTime = total + all.reduce((s, p) => s + p.soldFiat - p.boughtFiat, 0);

  const [still] = useState(reducedMotion);
  const [touch] = useState(touchFirst);
  const [counted, setCounted] = useState(still);
  const num = useRef<HTMLSpanElement>(null);
  const totalRef = useRef(total);
  totalRef.current = total;

  // The counter: an ease-out count-up from zero on the first showing, then it glides to each new live value.
  // It writes straight into the DOM, so a frame costs no React render.
  const shown = useRef(still ? total : 0);
  const text = useRef('');
  const paint = (v: number) => {
    const t = fmtFiat(v);
    if (t !== text.current && num.current) { num.current.textContent = t; text.current = t; }
  };
  const countStart = useRef(0);

  useEffect(() => {
    if (still || !active) return;
    let raf = 0;
    const tick = (now: number) => {
      if (!countStart.current) countStart.current = now;
      const p = Math.min(1, (now - countStart.current) / COUNT_MS);
      const goal = totalRef.current;
      if (p < 1) shown.current = goal * (1 - Math.pow(1 - p, 4));
      else {
        shown.current += (goal - shown.current) * 0.12;
        if (Math.abs(goal - shown.current) < 0.5) shown.current = goal;
        if (!counted) setCounted(true);
      }
      paint(shown.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [still, active, counted]); // eslint-disable-line react-hooks/exhaustive-deps -- paint only touches refs

  // without motion the counter is simply the value
  useEffect(() => {
    if (still) { shown.current = total; paint(total); }
  }, [still, total]); // eslint-disable-line react-hooks/exhaustive-deps

  const pct = (v: number) => (total > 0 ? (v / total) * 100 : 0);
  const share = (v: number) => (total > 0 ? fmtPct(pct(v), 0).replace('+', '') : '');

  return (
    <section className="hv-hero" aria-label="Portfolio">
      <div className="hv-hero-copy">
        <motion.p className="hv-eyebrow" {...rise(0)}>
          <span className="hv-dot" aria-hidden="true" /> Crypto portfolio · today
        </motion.p>
        <motion.h1 className="hv-value" {...rise(0.08)}>
          <span ref={num} aria-hidden="true" />
          <span className="sr-only">{fmtFiat(total)}</span>
        </motion.h1>
        <div className={`hv-result${counted ? ' in' : ''}`}>
          <span className="hv-label">All-time result</span>
          <span className={`hv-pl ${tone(allTime)}`}>{fmtSignedFiat(allTime)}</span>
          <span className="hv-note">value today + everything sold − everything bought</span>
        </div>
        {total > 0 && (
          <motion.div className="hv-mix" {...rise(0.25)}>
            <motion.div
              className="hv-mix-bar" aria-hidden="true"
              initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 1.1, ease: EASE, delay: 0.45 }}
            >
              <i style={{ flexBasis: `${pct(btcValue)}%`, background: 'var(--btc)' }} />
              {altValue > 0 && <i style={{ flexBasis: `${pct(altValue)}%`, background: 'var(--alt)' }} />}
            </motion.div>
            <div className="hv-mix-legend">
              <span><i style={{ background: 'var(--btc)' }} />Bitcoin <b>{fmtFiat(btcValue)}</b> <span className="hv-muted">{share(btcValue)}</span></span>
              {altValue > 0 && <span><i style={{ background: 'var(--alt)' }} />Altcoins <b>{fmtFiat(altValue)}</b> <span className="hv-muted">{share(altValue)}</span></span>}
            </div>
          </motion.div>
        )}
        {!still && (
          <motion.p className="hv-hint" aria-hidden="true" {...rise(0.6)}>
            <span aria-hidden="true" className="hv-hint-orb" />
            {touch ? 'Tap the background to draw points in, double-tap to let them go' : 'Click to draw points into the cursor, right-click to let them go'}
          </motion.p>
        )}
      </div>
    </section>
  );
}
