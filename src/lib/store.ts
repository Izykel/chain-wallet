/**
 * Tiny persisted store (localStorage) with cross-tab sync.
 * This is the "mock backend": swap `setState` writes in ./actions.ts for API calls
 * when a server is available — UI components only talk to actions and selectors.
 */
import type { AppState } from '../types';
import { createSeed, makeReferralCode } from './seed';
import { REMOTE } from './supabase';

const STORAGE_KEY = 'chain-wallet:state:v1';
type Listener = () => void;

function load(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppState;
      const migrated = migrate(parsed);
      if (migrated) {
        // Save upgrades straight away so generated values (e.g. referral codes) stay stable.
        if (migrated.version !== parsed.version) localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        return migrated;
      }
    }
  } catch {
    /* corrupted storage — fall through to seed */
  }
  return createSeed();
}

const OLD_SEASONS: Record<string, string> = {
  'Harmattan season': 'Bitcoin season',
  'Festive season': 'Altcoin season',
  'Rainy season': 'Neutral zone',
};

/** Upgrade saved data from older app versions instead of wiping the user's demo progress. */
function migrate(parsed: AppState | null): AppState | null {
  if (!parsed || typeof parsed.version !== 'number') return null;
  let s = parsed;
  if (s.version === 1) {
    // v2 adds stock holdings: give the seeded demo users their seeded shares.
    const seedStocks = Object.fromEntries(createSeed().users.map((u) => [u.id, u.stocks]));
    s = { ...s, version: 2, users: s.users.map((u) => ({ ...u, stocks: u.stocks ?? seedStocks[u.id] ?? {} })) };
  }
  if (s.version === 2) {
    // v3 adds referrals and the sign-up bonus.
    const seed = createSeed();
    const seedUser = Object.fromEntries(seed.users.map((u) => [u.id, u]));
    const taken: string[] = [];
    s = {
      ...s,
      version: 3,
      settings: { ...s.settings, signupBonusUsd: s.settings.signupBonusUsd ?? 10, referralRewardUsd: s.settings.referralRewardUsd ?? 5 },
      users: s.users.map((u) => {
        const code = u.referralCode ?? seedUser[u.id]?.referralCode ?? makeReferralCode(u.name, taken);
        taken.push(code);
        return { ...u, referralCode: code, referredBy: u.referredBy ?? seedUser[u.id]?.referredBy };
      }),
    };
  }
  if (s.version === 3) {
    // v4 adds gender for the default character avatar; fill it in for the seeded demo users.
    const seedGender = Object.fromEntries(createSeed().users.map((u) => [u.id, u.gender]));
    s = { ...s, version: 4, users: s.users.map((u) => ({ ...u, gender: u.gender ?? seedGender[u.id] })) };
  }
  if (s.version === 4) {
    // v5 renames the stake seasons to market cycles.
    const rename = (name: string) => OLD_SEASONS[name] ?? name;
    s = {
      ...s,
      version: 5,
      settings: { ...s.settings, seasonLabel: rename(s.settings.seasonLabel) },
      investments: s.investments.map((i) => ({ ...i, season: rename(i.season) })),
    };
  }
  return s.version === 5 ? s : null;
}

/** Backend mode starts empty; ./remote.ts fills it from Supabase once the saved sign-in is checked. */
export function emptyState(booting: boolean): AppState {
  const seed = createSeed();
  return {
    ...seed,
    session: { userId: null, adminUnlocked: false, booting },
    users: [],
    deposits: [],
    withdrawals: [],
    kyc: [],
    investments: [],
    transactions: [],
    notifications: [],
    audit: [],
    broadcasts: [],
    transfers: [],
  };
}

let state: AppState = REMOTE ? emptyState(true) : load();
const listeners = new Set<Listener>();

function emit() {
  listeners.forEach((l) => l());
}

export function getState(): AppState {
  return state;
}

export function setState(updater: (s: AppState) => AppState): void {
  state = updater(state);
  if (REMOTE) return emit(); // the server is the source of truth; nothing is saved in the browser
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
// Backend mode syncs through Supabase Realtime instead.
if (typeof window !== 'undefined' && !REMOTE) {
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
