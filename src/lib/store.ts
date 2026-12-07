/**
 * Tiny persisted store (localStorage) with cross-tab sync.
 * This is the "mock backend": swap `setState` writes in ./actions.ts for API calls
 * when a server is available — UI components only talk to actions and selectors.
 */
import type { AppState } from '../types';
import { createSeed } from './seed';

const STORAGE_KEY = 'chain-wallet:state:v1';
type Listener = () => void;

function load(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const migrated = migrate(JSON.parse(raw));
      if (migrated) return migrated;
    }
  } catch {
    /* corrupted storage — fall through to seed */
  }
  return createSeed();
}

/** Upgrade saved data from older app versions instead of wiping the user's demo progress. */
function migrate(parsed: AppState | null): AppState | null {
  if (!parsed || typeof parsed.version !== 'number') return null;
  let s = parsed;
  if (s.version === 1) {
    // v2 adds stock holdings: give the seeded demo users their seeded shares.
    const seedStocks = Object.fromEntries(createSeed().users.map((u) => [u.id, u.stocks]));
    s = { ...s, version: 2, users: s.users.map((u) => ({ ...u, stocks: u.stocks ?? seedStocks[u.id] ?? {} })) };
  }
  return s.version === 2 ? s : null;
}

let state: AppState = load();
const listeners = new Set<Listener>();

function emit() {
  listeners.forEach((l) => l());
}

export function getState(): AppState {
  return state;
}

export function setState(updater: (s: AppState) => AppState): void {
  state = updater(state);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* storage full / private mode — keep in memory */
  }
  emit();
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function resetDemoData(): void {
  const session = state.session;
  setState(() => ({ ...createSeed(), session }));
}

// Keep tabs in sync (e.g. admin console open in another tab approves a deposit).
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY && e.newValue) {
      try {
        const next = migrate(JSON.parse(e.newValue));
        if (next) {
          state = next;
          emit();
        }
      } catch {
        /* ignore */
      }
    }
  });
}
