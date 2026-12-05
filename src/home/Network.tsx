import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  CAPACITY_VBPS, TYPICAL_TX_VB, feeColor, halving,
  type MinedBlock, type Network, type ProjectedBlock,
} from '../lib/mempool';
import { NB, fmtFiat, fmtNum, fmtPct } from '../lib/format';

/** Live Bitcoin network from mempool.space: the block strip, fees, the latest block, live transactions, mempool, difficulty, halving. */

const EASE = [0.22, 1, 0.36, 1] as const;
const SITE = 'https://mempool.space';

// ---------------------------------------------------------------- formatting
const rate = (v: number) => (v >= 10 ? fmtNum(v) : fmtNum(v, 1));
const satVb = (v: number) => `${rate(v)}${NB}sat/vB`;
const mb = (bytes: number) => `${fmtNum(bytes / 1e6, 2)}${NB}MB`;
const btcAmt = (sats: number) => `${fmtNum(sats / 1e8, sats >= 1e8 ? 2 : 4)}${NB}₿`;
const dateEn = (ms: number, withDay = true) =>
  new Date(ms).toLocaleDateString('en-GB', withDay ? { day: 'numeric', month: 'short', year: 'numeric' } : { month: 'long', year: 'numeric' });

function ago(unixS: number, now: number) {
  const s = Math.max(0, Math.round(now / 1000 - unixS));
  if (s < 60) return `${s}${NB}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}${NB}min ago`;
  return `${Math.floor(m / 60)}${NB}h ${m % 60}${NB}min ago`;
}

/** Re-renders every `ms`, for "3 min ago" labels. */
function useNow(ms: number) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

const HEX = '0123456789abcdef';
/** A hex string that "decodes" left to right whenever it changes. */
function useDecode(value: string | undefined) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(value ?? '');
  const raf = useRef(0);
  useEffect(() => {
    if (!value) return;
    if (reduced) { setShown(value); return; }
    const start = performance.now();
    const step = () => {
      const done = Math.min(1, (performance.now() - start) / 1100);
      const locked = Math.floor(done * value.length);
      setShown(value.slice(0, locked) + Array.from({ length: value.length - locked }, () => HEX[(Math.random() * 16) | 0]).join(''));
      if (done < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [value, reduced]);
  return shown;
}

// ---------------------------------------------------------------- the block strip
/**
 * A block as a glass prism: neon edges in the fee color, the fill level glowing like a charged cell, a scan
 * line sweeping it. Mined blocks are solid glass, the projected ones in the mempool are wireframe holograms.
 * The block miners work on right now (the first projected one) is lit up: a light runs round its edges, its
 * level ripples, a nonce ticks under it, and a bridge of light ties it across "now" to the chain. The block
 * after it is marked as up next. A link of light runs between neighbours.
 */
function Cube({ fill, median, link, mining, children }: {
  fill: number; median: number; link?: 'chain' | 'bridge'; mining?: boolean; children: ReactNode;
}) {
  return (
    <div className="hv-cube" style={{ '--fill': `${Math.round(Math.min(1, fill) * 100)}%`, '--fee': feeColor(median) } as CSSProperties}>
      <i className="hv-cube-top" aria-hidden="true" />
      <i className="hv-cube-side" aria-hidden="true" />
      <i className="hv-cube-level" aria-hidden="true" />
      <i className="hv-cube-scan" aria-hidden="true" />
      {mining && <i className="hv-cube-ring" aria-hidden="true" />}
      <div className="hv-cube-body">{children}</div>
      {link && <i className={`hv-link${link === 'bridge' ? ' bridge' : ''}`} aria-hidden="true"><b /></i>}
    </div>
  );
}

/** Hash attempts: a nonce that never stops changing while a block is being mined. */
function Nonce() {
  const reduced = useReducedMotion();
  const roll = () => Array.from({ length: 8 }, () => HEX[(Math.random() * 16) | 0]).join('');
  const [v, setV] = useState(roll);
  useEffect(() => {
    if (reduced) return;
    const id = setInterval(() => setV(roll()), 90);
    return () => clearInterval(id);
  }, [reduced]);
  return <span className="hv-nonce" title="Miners try nonce after nonce until a hash is low enough">nonce 0x{v}</span>;
}

const minutesSince = (unixS: number, now: number) => Math.max(0, Math.floor((now / 1000 - unixS) / 60));

function Projected({ b, i, since, now }: { b: ProjectedBlock; i: number; since?: number; now: number }) {
  const lo = b.feeRange[0] ?? b.medianFee, hi = b.feeRange[b.feeRange.length - 1] ?? b.medianFee;
  const mining = i === 0, next = i === 1;
  return (
    <motion.div layout className={`hv-block projected${mining ? ' mining' : next ? ' next' : ''}`} transition={{ duration: 0.6, ease: EASE }}>
      <span className="hv-block-label">
        {mining ? <><i className="hv-live" aria-hidden="true" />Mining now</> : next ? 'Up next' : <>in ~{(i + 1) * 10}{NB}min</>}
      </span>
      <Cube fill={b.blockVSize / 1e6} median={b.medianFee} link={mining ? 'bridge' : 'chain'} mining={mining}>
        <b>~{satVb(b.medianFee)}</b>
        <small>{rate(lo)} – {rate(hi)}{NB}sat/vB</small>
        <span>{mb(b.blockSize)}</span>
        <span>{fmtNum(b.nTx)}{NB}tx</span>
        {mining && since != null && <em>{minutesSince(since, now)}{NB}min in</em>}
      </Cube>
      {mining ? <Nonce /> : <span className="hv-block-foot">{next ? `in ~${(i + 1) * 10}${NB}min` : 'in the mempool'}</span>}
    </motion.div>
  );
}

function Mined({ b, now, latest, last }: { b: MinedBlock; now: number; latest: boolean; last: boolean }) {
  const x = b.extras;
  const median = x?.medianFee ?? 1;
  const lo = x?.feeRange[0] ?? median, hi = x?.feeRange[x.feeRange.length - 1] ?? median;
  return (
    <motion.a
      layout
      className={`hv-block mined${latest ? ' latest' : ''}`}
      href={`${SITE}/block/${b.id}`} target="_blank" rel="noreferrer"
      title={`Block ${fmtNum(b.height)} on mempool.space`}
      initial={{ opacity: 0, x: -50, scale: 0.8, filter: 'brightness(2.2)' }}
      animate={{ opacity: 1, x: 0, scale: 1, filter: 'brightness(1)' }}
      exit={{ opacity: 0, scale: 0.8 }}
      transition={{ duration: 0.7, ease: EASE }}
    >
      <span className="hv-block-label">#{fmtNum(b.height)}</span>
      <Cube fill={b.weight / 4e6} median={median} link={last ? undefined : 'chain'}>
        <b>~{satVb(median)}</b>
        <small>{rate(lo)} – {rate(hi)}{NB}sat/vB</small>
        <span>{mb(b.size)}</span>
        <span>{fmtNum(b.tx_count)}{NB}tx</span>
        <em>{ago(b.timestamp, now)}</em>
      </Cube>
      <span className="hv-block-foot">{x?.pool?.name ?? '—'}</span>
    </motion.a>
  );
}

function BlockStrip({ net, now }: { net: Network; now: number }) {
  const scroller = useRef<HTMLDivElement>(null);
  // narrow screens scroll the strip: start at the divider ("now") so the newest blocks are in view
  useEffect(() => {
    const el = scroller.current, d = el?.querySelector<HTMLElement>('.hv-divider');
    if (el && d && el.scrollWidth > el.clientWidth) el.scrollLeft = d.offsetLeft - el.clientWidth * 0.45;
  }, [net.blocks.length > 0 && net.projected.length > 0]);
  if (!net.blocks.length && !net.projected.length) return <div className="hv-strip-empty">Loading blocks…</div>;
  return (
    <div className="hv-strip" ref={scroller}>
      <div className="hv-strip-row">
        {net.projected.slice(0, 3).map((b, i) => ({ b, i })).reverse().map(({ b, i }) => <Projected key={`p${i}`} b={b} i={i} since={net.blocks[0]?.timestamp} now={now} />)}
        <div className="hv-divider" aria-hidden="true"><i /><span>now</span></div>
        <AnimatePresence initial={false} mode="popLayout">
          {net.blocks.slice(0, 5).map((b, i, list) => <Mined key={b.height} b={b} now={now} latest={i === 0} last={i === list.length - 1} />)}
        </AnimatePresence>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- tiles
function Tile({ title, index, className = '', children, aside }: { title: string; index: number; className?: string; children: ReactNode; aside?: ReactNode }) {
  const onMove = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
  };
  return (
    <motion.article
      className={`hv-tile glass ${className}`}
      onPointerMove={onMove}
      initial={{ opacity: 0, y: 36 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 'some' }}
      transition={{ duration: 0.8, ease: EASE, delay: (index % 3) * 0.08 }}
    >
      <header className="hv-tile-head"><h3>{title}</h3>{aside}</header>
      {children}
    </motion.article>
  );
}

function Bar({ value, marker, color }: { value: number; marker?: number; color?: string }) {
  return (
    <div className="hv-bar" role="presentation">
      <motion.i
        style={{ background: color, transformOrigin: 'left' }}
        initial={{ scaleX: 0 }} whileInView={{ scaleX: Math.max(0, Math.min(1, value)) }} viewport={{ once: true }}
        transition={{ duration: 1.2, ease: EASE }}
      />
      {marker != null && <b style={{ left: `${Math.max(0, Math.min(1, marker)) * 100}%` }} />}
    </div>
  );
}

function FeesTile({ net, btcFiat }: { net: Network; btcFiat: number }) {
  const f = net.fees;
  const rows: [string, number | undefined][] = [
    ['Next block', f?.fastestFee], ['Within 30 minutes', f?.halfHourFee], ['Within an hour', f?.hourFee], ['No rush', f?.economyFee],
  ];
  return (
    <Tile title="Fees" index={0} aside={<span className="hv-tile-note">typical payment ≈ {TYPICAL_TX_VB}{NB}vB</span>}>
      <ul className="hv-fees">
        {rows.map(([label, v]) => (
          <li key={label}>
            <i style={{ background: v != null ? feeColor(v) : undefined }} />
            <span>{label}</span>
            <b>{v != null ? satVb(v) : '—'}</b>
            <em>{v != null && btcFiat ? fmtFiat((v * TYPICAL_TX_VB * btcFiat) / 1e8, 2) : ''}</em>
          </li>
        ))}
      </ul>
    </Tile>
  );
}

function LastBlockTile({ net, now, btcFiat }: { net: Network; now: number; btcFiat: number }) {
  const b = net.blocks[0];
  const hash = useDecode(b?.id);
  const x = b?.extras;
  return (
    <Tile title="Latest block" index={1} aside={b && <span className="hv-tile-note">{ago(b.timestamp, now)}</span>}>
      {b ? (
        <>
          <div className="hv-big">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span key={b.height} initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -24, opacity: 0 }} transition={{ duration: 0.5, ease: EASE }}>
                #{fmtNum(b.height)}
              </motion.span>
            </AnimatePresence>
          </div>
          <code className="hv-hash" title="Block hash">{hash.slice(0, 32)}<br />{hash.slice(32)}</code>
          <dl className="hv-kv">
            <div><dt>Mined by</dt><dd>{x?.pool?.name ?? '—'}</dd></div>
            <div><dt>Transactions</dt><dd>{fmtNum(b.tx_count)}</dd></div>
            <div><dt>Reward</dt><dd>{x ? btcAmt(x.reward) : '—'}</dd></div>
            <div><dt>Of which fees</dt><dd>{x ? <>{btcAmt(x.totalFees)} <span className="hv-muted">{btcFiat ? fmtFiat((x.totalFees * btcFiat) / 1e8) : ''}</span></> : '—'}</dd></div>
          </dl>
        </>
      ) : <p className="hv-muted">Waiting for data…</p>}
    </Tile>
  );
}

function TxTile({ net, btcFiat }: { net: Network; btcFiat: number }) {
  return (
    <Tile title="Transactions right now" index={2} aside={<span className="hv-tile-note">newest in the mempool</span>}>
      <ul className="hv-txs">
        {/* new transactions fade in at the top; old ones drop off the end (no layout animation: rows arrive every few seconds) */}
        {net.txs.slice(0, 6).map((t) => (
            <motion.li
              key={t.txid}
              initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.4, ease: EASE }}
            >
              <a href={`${SITE}/tx/${t.txid}`} target="_blank" rel="noreferrer" title="Transaction on mempool.space">
                <code>{t.txid.slice(0, 8)}…</code>
                <b>{btcAmt(t.value)}</b>
                <span className="hv-muted">{btcFiat ? fmtFiat((t.value * btcFiat) / 1e8) : ''}</span>
                <i style={{ color: feeColor(t.rate), background: `color-mix(in srgb, ${feeColor(t.rate)} 14%, transparent)` }}>{satVb(t.rate)}</i>
              </a>
            </motion.li>
        ))}
        {!net.txs.length && <li className="hv-muted">{net.status === 'snapshot' ? 'The transaction stream needs the live connection.' : 'Waiting for data…'}</li>}
      </ul>
    </Tile>
  );
}

function MempoolTile({ net }: { net: Network }) {
  const m = net.mempool;
  const load = net.inflow != null ? net.inflow / CAPACITY_VBPS : null;
  return (
    <Tile title="Mempool" index={3} aside={<span className="hv-tile-note">awaiting confirmation</span>}>
      <div className="hv-big">{m ? fmtNum(m.size) : '—'}<small>{NB}transactions</small></div>
      <dl className="hv-kv">
        <div><dt>Size</dt><dd>{m ? `${fmtNum(m.bytes / 1e6, 1)}${NB}vMB` : '—'}</dd></div>
        <div><dt>To clear</dt><dd>{m ? `≈${NB}${fmtNum(Math.ceil(m.bytes / 1e6))}${NB}blocks` : '—'}</dd></div>
        <div><dt>Fees waiting</dt><dd>{m ? `${fmtNum(m.total_fee, 2)}${NB}₿` : '—'}</dd></div>
      </dl>
      {load != null && (
        <div className="hv-gauge">
          <div className="hv-gauge-label"><span>Inflow {fmtNum(net.inflow!)}{NB}vB/s</span><span>{fmtNum(load * 100)}{NB}% of block capacity</span></div>
          <Bar value={load} color={load > 1 ? 'var(--hv-neg)' : 'var(--hv-accent-2)'} />
        </div>
      )}
    </Tile>
  );
}

function DifficultyTile({ net }: { net: Network }) {
  const d = net.difficulty, h = net.hashrate;
  return (
    <Tile title="Difficulty adjustment" index={4} aside={d && <span className="hv-tile-note">block {fmtNum(d.nextRetargetHeight)}</span>}>
      <div className="hv-big">
        <span className={d ? (d.difficultyChange >= 0 ? 'hv-up' : 'hv-down') : ''}>{d ? fmtPct(d.difficultyChange, 2) : '—'}</span>
        <small>{NB}estimate</small>
      </div>
      {d && (
        <>
          <Bar value={d.progressPercent / 100} />
          <div className="hv-gauge-label"><span>{fmtNum(d.progressPercent)}{NB}% of the epoch</span><span>{fmtNum(d.remainingBlocks)} blocks left · ~{dateEn(d.estimatedRetargetDate)}</span></div>
        </>
      )}
      <dl className="hv-kv">
        <div><dt>Avg block time</dt><dd>{d ? `${fmtNum(d.timeAvg / 60000, 1)}${NB}min` : '—'}</dd></div>
        <div><dt>Hashrate</dt><dd>{h ? `${fmtNum(h.current / 1e18)}${NB}EH/s` : '—'}</dd></div>
        <div><dt>Difficulty</dt><dd>{h ? `${fmtNum(h.difficulty / 1e12, 2)}${NB}T` : '—'}</dd></div>
      </dl>
    </Tile>
  );
}

function HalvingTile({ net, now }: { net: Network; now: number }) {
  const height = net.blocks[0]?.height;
  const hv = height ? halving(height) : null;
  const days = hv ? Math.max(0, Math.round((hv.eta - now) / 86_400_000)) : null;
  return (
    <Tile title="Halving" index={5} aside={hv && <span className="hv-tile-note">block {fmtNum(hv.next)}</span>}>
      <div className="hv-big">{days != null ? <>~{fmtNum(days)}<small>{NB}days</small></> : '—'}</div>
      {hv && (
        <>
          <Bar value={hv.progress} color="var(--hv-accent-3)" />
          <div className="hv-gauge-label"><span>{fmtNum(hv.progress * 100)}{NB}% of the way</span><span>{fmtNum(hv.remaining)} blocks left · ~{dateEn(hv.eta, false)}</span></div>
          <dl className="hv-kv">
            <div><dt>Block subsidy</dt><dd>{fmtNum(hv.subsidy, 3)}{NB}₿ → {fmtNum(hv.nextSubsidy, 4)}{NB}₿</dd></div>
          </dl>
        </>
      )}
    </Tile>
  );
}

// ---------------------------------------------------------------- section
const STATUS: Record<Network['status'], string> = {
  connecting: 'Connecting…', live: 'Live', snapshot: 'Fallback data (refreshed every minute)', offline: 'mempool.space unreachable',
};

export function NetworkSection({ net, btcFiat }: { net: Network; btcFiat: number }) {
  const now = useNow(10_000);
  return (
    <section className="hv-section" aria-labelledby="hv-net-title">
      <motion.div
        className="hv-section-head"
        initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 'some' }}
        transition={{ duration: 0.8, ease: EASE }}
      >
        <p className="hv-kicker">
          <span className="hv-pulse" data-state={net.status} aria-hidden="true" /> Bitcoin network · {STATUS[net.status]}
        </p>
        <h2 id="hv-net-title" className="hv-h2">The blockchain, right now.<br /><span className="hv-muted-strong">Blocks, fees, mempool.</span></h2>
      </motion.div>

      <BlockStrip net={net} now={now} />

      <div className="hv-tiles">
        <FeesTile net={net} btcFiat={btcFiat} />
        <LastBlockTile net={net} now={now} btcFiat={btcFiat} />
        <TxTile net={net} btcFiat={btcFiat} />
        <MempoolTile net={net} />
        <DifficultyTile net={net} />
        <HalvingTile net={net} now={now} />
      </div>

      <p className="hv-source">
        Data: <a href={SITE} target="_blank" rel="noreferrer">mempool.space</a> (public API and WebSocket). Only requests for network
        data go out, nothing from your ledger. The halving estimate assumes the 10-minute block target.
      </p>
    </section>
  );
}
