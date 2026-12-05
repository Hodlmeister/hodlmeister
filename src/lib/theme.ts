import { useEffect, useState } from 'react';

/** 'auto' follows the OS; 'light' / 'dark' are pinned and saved in localStorage. */
export type ThemePref = 'auto' | 'light' | 'dark';
export type Theme = 'light' | 'dark';

const KEY = 'hodlmeister:theme';

export function applyTheme(pref: ThemePref) {
  if (pref === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', pref);
}

/** The one theme state of the app (the ◐ / ☾ / ☀ button cycles it); Home's 3D scene and the charts read `resolved`. */
export function useTheme() {
  const [pref, setPrefState] = useState<ThemePref>(() => {
    try { return (localStorage.getItem(KEY) as ThemePref) || 'auto'; } catch { return 'auto'; }
  });
  const [osDark, setOsDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const on = () => setOsDark(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const setPref = (next: ThemePref) => {
    applyTheme(next); // before re-render, so charts read the new CSS variables
    try { localStorage.setItem(KEY, next); } catch { /* ignore */ }
    setPrefState(next);
  };
  const cycle = () => setPref(pref === 'auto' ? 'dark' : pref === 'dark' ? 'light' : 'auto');
  const resolved: Theme = pref === 'auto' ? (osDark ? 'dark' : 'light') : pref;
  return { pref, resolved, cycle, setPref };
}
