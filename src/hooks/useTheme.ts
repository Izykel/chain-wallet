import { useSyncExternalStore } from 'react';

/** 'system' follows the device setting. Saved per device, so it also applies on the sign-in screen. */
export type ThemePref = 'system' | 'light' | 'dark';
export type Theme = 'light' | 'dark';

const KEY = 'chain-wallet:theme';
const media = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
const listeners = new Set<() => void>();

function readPref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

let pref: ThemePref = readPref();

function resolve(p: ThemePref): Theme {
  return p === 'system' ? (media?.matches ? 'dark' : 'light') : p;
}

/** Apply the theme to <html>; index.html runs the same logic before first paint. */
function apply(animate: boolean) {
  const root = document.documentElement;
  const theme = resolve(pref);
  if (animate) root.classList.add('theme-switching');
  root.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#121b2d' : '#ffffff');
  if (animate) window.setTimeout(() => root.classList.remove('theme-switching'), 300);
  listeners.forEach((l) => l());
}

export function setThemePref(next: ThemePref): void {
  pref = next;
  try {
    if (next === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, next);
  } catch {
    /* private mode: keep it for this visit */
  }
  apply(true);
}

if (typeof window !== 'undefined') {
  apply(false);
  media?.addEventListener('change', () => pref === 'system' && apply(true));
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      pref = readPref();
      apply(true);
    }
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const snapshot = () => `${pref}|${resolve(pref)}`;

export function useTheme(): { pref: ThemePref; theme: Theme; setPref: (p: ThemePref) => void; toggle: () => void } {
  const [p, theme] = useSyncExternalStore(subscribe, snapshot).split('|') as [ThemePref, Theme];
  return { pref: p, theme, setPref: setThemePref, toggle: () => setThemePref(theme === 'dark' ? 'light' : 'dark') };
}
