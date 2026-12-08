import { useSyncExternalStore } from 'react';

/**
 * "Hide balance" privacy mode: balances and amounts show as •••• (e.g. when using the app in public).
 * Kept per device in localStorage, shared by every screen.
 */
const KEY = 'chain-wallet:hide-balance';
export const MASK = '••••••';

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === 'true';
  } catch {
    return false;
  }
}

let hidden = read();
const listeners = new Set<() => void>();

export function toggleHideBalance(): void {
  hidden = !hidden;
  try {
    localStorage.setItem(KEY, String(hidden));
  } catch {
    /* private mode: lasts for this visit */
  }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** True while balances are hidden. */
export function useHideBalance(): boolean {
  return useSyncExternalStore(subscribe, () => hidden);
}
