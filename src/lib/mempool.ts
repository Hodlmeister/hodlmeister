import { useEffect, useRef, useState } from 'react';

/**
 * Live Bitcoin network data from mempool.space's public API (no key, CORS open).
 * One WebSocket brings blocks, the projected next blocks, fees, mempool size, the difficulty epoch and the latest
 * transactions as they happen; the hashrate comes by REST every 10 minutes. If the socket can't connect, a REST
 * snapshot fills in once a minute. Only requests for public data go out: nothing from the ledger.
 */

const HOST = 'mempool.space';
const WS_URL = `wss://${HOST}/api/v1/ws`;
const API = `https://${HOST}/api`;
const KEEP_BLOCKS = 8;

export interface MinedBlock {
  id: string;
  height: number;
  /** unix seconds */
  timestamp: number;
  tx_count: number;
  size: number;
  weight: number;
  extras?: {
    medianFee: number;
    feeRange: number[];
    /** sats */
    totalFees: number;
    /** subsidy + fees, sats */
    reward: number;
    pool?: { name: string; slug: string };
  };
}
export interface ProjectedBlock { blockSize: number; blockVSize: number; nTx: number; totalFees: number; medianFee: number; feeRange: number[] }
export interface Fees { fastestFee: number; halfHourFee: number; hourFee: number; economyFee: number; minimumFee: number }
export interface Difficulty {
  progressPercent: number;
  difficultyChange: number;
  /** ms since epoch */
  estimatedRetargetDate: number;
  remainingBlocks: number;
  nextRetargetHeight: number;
  /** average block time this epoch, ms */
  timeAvg: number;
}
/** size: unconfirmed transactions, bytes: their virtual size, total_fee: BTC */
export interface MempoolInfo { size: number; bytes: number; total_fee: number }
export interface LiveTx { txid: string; fee: number; vsize: number; value: number; rate: number }

export interface Network {
  status: 'connecting' | 'live' | 'snapshot' | 'offline';
  /** newest first */
  blocks: MinedBlock[];
  /** the next blocks as the mempool would fill them now, next one first */
  projected: ProjectedBlock[];
  fees: Fees | null;
  difficulty: Difficulty | null;
  mempool: MempoolInfo | null;
  /** vB per second entering the mempool */
  inflow: number | null;
  txs: LiveTx[];
  hashrate: { current: number; difficulty: number } | null;
  /** counts blocks that arrived while the page was open (drives the "new block" effects) */
  newBlocks: number;
}

const EMPTY: Network = {
  status: 'connecting', blocks: [], projected: [], fees: null, difficulty: null, mempool: null, inflow: null, txs: [], hashrate: null, newBlocks: 0,
};

const getJson = async <T,>(path: string): Promise<T> => {
  const r = await fetch(`${API}${path}`);
  if (!r.ok) throw new Error(`${r.status} ${path}`);
  return r.json() as Promise<T>;
};

/** Merges one socket message (any subset of keys) into the state. */
function merge(s: Network, m: Record<string, unknown>): Network {
  const n = { ...s, status: 'live' as const };
  if (Array.isArray(m.blocks)) n.blocks = [...(m.blocks as MinedBlock[])].sort((a, b) => b.height - a.height).slice(0, KEEP_BLOCKS);
  if (m.block && typeof m.block === 'object') {
    const b = m.block as MinedBlock;
    if (!n.blocks.some((x) => x.height >= b.height)) {
      n.blocks = [b, ...n.blocks].slice(0, KEEP_BLOCKS);
      n.newBlocks = s.newBlocks + 1;
    }
  }
  if (Array.isArray(m['mempool-blocks'])) n.projected = m['mempool-blocks'] as ProjectedBlock[];
  if (m.fees) n.fees = m.fees as Fees;
  if (m.da) n.difficulty = m.da as Difficulty;
  if (m.mempoolInfo) n.mempool = m.mempoolInfo as MempoolInfo;
  if (typeof m.vBytesPerSecond === 'number') n.inflow = m.vBytesPerSecond;
  if (Array.isArray(m.transactions)) n.txs = m.transactions as LiveTx[];
  return n;
}

async function restSnapshot(): Promise<Partial<Network>> {
  const [blocks, projected, fees, difficulty, mp] = await Promise.all([
    getJson<MinedBlock[]>('/v1/blocks'),
    getJson<ProjectedBlock[]>('/v1/fees/mempool-blocks'),
    getJson<Fees>('/v1/fees/recommended'),
    getJson<Difficulty>('/v1/difficulty-adjustment'),
    getJson<{ count: number; vsize: number; total_fee: number }>('/mempool'),
  ]);
  return {
    blocks: blocks.slice(0, KEEP_BLOCKS), projected, fees, difficulty,
    mempool: { size: mp.count, bytes: mp.vsize, total_fee: mp.total_fee / 1e8 },
  };
}

/** Network data while `active` (the Home tab is shown); the socket closes when it isn't. */
export function useNetwork(active: boolean): Network {
  const [state, setState] = useState<Network>(EMPTY);
  const got = useRef(false);

  useEffect(() => {
    if (!active) return;
    let ws: WebSocket | null = null;
    let closed = false;
    let retry = 0;
    let reconnectT: number | undefined, pingT: number | undefined, restT: number | undefined;

    const snapshot = () => {
      restSnapshot()
        .then((p) => { if (!closed) setState((s) => (s.status === 'live' ? s : { ...s, ...p, status: 'snapshot' })); })
        .catch(() => { if (!closed && !got.current) setState((s) => ({ ...s, status: 'offline' })); });
    };

    const connect = () => {
      ws = new WebSocket(WS_URL);
      ws.onopen = () => {
        retry = 0;
        ws?.send(JSON.stringify({ action: 'init' }));
        ws?.send(JSON.stringify({ action: 'want', data: ['blocks', 'stats', 'mempool-blocks'] }));
        clearInterval(pingT);
        pingT = window.setInterval(() => ws?.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ action: 'ping' })), 30_000);
        clearInterval(restT);
      };
      ws.onmessage = (e) => {
        try {
          const m = JSON.parse(e.data as string) as Record<string, unknown>;
          got.current = true;
          setState((s) => merge(s, m));
        } catch { /* not JSON: ignore */ }
      };
      ws.onclose = () => {
        clearInterval(pingT);
        if (closed) return;
        // fall back to REST while the socket is down, and try again with a growing pause (2 s … 60 s)
        setState((s) => (s.status === 'live' ? { ...s, status: 'snapshot' } : s));
        snapshot();
        clearInterval(restT);
        restT = window.setInterval(snapshot, 60_000);
        reconnectT = window.setTimeout(connect, Math.min(60_000, 2000 * 2 ** retry++));
      };
    };
    connect();

    // hashrate is not on the socket
    const loadHashrate = () =>
      getJson<{ currentHashrate: number; currentDifficulty: number }>('/v1/mining/hashrate/3d')
        .then((h) => { if (!closed) setState((s) => ({ ...s, hashrate: { current: h.currentHashrate, difficulty: h.currentDifficulty } })); })
        .catch(() => { /* optional */ });
    loadHashrate();
    const hashT = window.setInterval(loadHashrate, 600_000);

    return () => {
      closed = true;
      clearTimeout(reconnectT); clearInterval(pingT); clearInterval(restT); clearInterval(hashT);
      if (ws) { ws.onclose = null; ws.close(); }
    };
  }, [active]);

  return state;
}

// ---------------------------------------------------------------- derived numbers
export const HALVING_INTERVAL = 210_000;

/** Where the chain stands in its halving epoch. Time left assumes the 10-minute target the difficulty steers to. */
export function halving(height: number) {
  const epoch = Math.floor(height / HALVING_INTERVAL);
  const next = (epoch + 1) * HALVING_INTERVAL;
  const remaining = next - height;
  return {
    next,
    remaining,
    progress: (height - epoch * HALVING_INTERVAL) / HALVING_INTERVAL,
    subsidy: 50 / 2 ** epoch,
    nextSubsidy: 50 / 2 ** (epoch + 1),
    eta: Date.now() + remaining * 600_000,
  };
}

/** A typical payment (1 input, 2 outputs, native segwit) is about 141 vB. */
export const TYPICAL_TX_VB = 141;

/** Block capacity in vB per second at the 10-minute target: 1 000 000 vB / 600 s. */
export const CAPACITY_VBPS = 1_000_000 / 600;

/** Color for a fee rate in sat/vB: green when cheap, through yellow and red, to violet when very expensive. */
export function feeColor(rate: number) {
  const t = Math.max(0, Math.min(1, Math.log(Math.max(1, rate)) / Math.log(200)));
  return `hsl(${(152 - 232 * t + 360) % 360} 72% 50%)`;
}
