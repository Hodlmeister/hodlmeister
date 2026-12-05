import { Suspense, lazy, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import type { Theme } from '../lib/theme';

// three.js and R3F are the heaviest part of the app: their own chunk, fetched right after the first paint
const CryptoScene = lazy(() => import('../home/CryptoScene'));

const KEY = 'hodlmeister:backdrop';

/** The background animation on / off (the ✦ button in the top bar), saved in localStorage; on by default. */
export function useBackdropPref() {
  const [on, setOn] = useState(() => {
    try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; }
  });
  const toggle = () => {
    try { localStorage.setItem(KEY, on ? 'off' : 'on'); } catch { /* ignore */ }
    setOn(!on);
  };
  return { on, toggle };
}

/**
 * The WebGL particle scene fixed behind every tab. It stays mounted across tab switches (no reload, no jump),
 * pauses under the full-screen map and is unmounted entirely when switched off. Off Home a veil softens it,
 * so the tables and charts keep reading cleanly.
 */
export function Backdrop({ on, theme, home, paused, pulse }: {
  on: boolean; theme: Theme; home: boolean; paused?: boolean; pulse: number;
}) {
  const reduced = useReducedMotion() ?? false;
  if (!on) return null;
  return (
    <>
      <Suspense fallback={null}>
        <CryptoScene theme={theme} reducedMotion={reduced} pulse={pulse} home={home} paused={!!paused} />
      </Suspense>
      {!home && <div className="bg-veil" aria-hidden="true" />}
    </>
  );
}
