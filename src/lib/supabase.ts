import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

/**
 * True when the app talks to the Supabase backend. Without VITE_SUPABASE_* the app runs as the
 * original browser-only demo (data in localStorage, demo accounts, no passwords).
 */
export const REMOTE = Boolean(url && key);

// ---------------------------------------------------------------- "Remember me"
// Remembered: the session is kept in localStorage and survives closing the browser.
// Not remembered: it lives in sessionStorage, so closing the tab signs the user out.

const REMEMBER_KEY = 'chain-wallet:remember';

function readRemember(): boolean {
  try {
    return localStorage.getItem(REMEMBER_KEY) !== 'false';
  } catch {
    return true;
  }
}

let remember = readRemember();

export const getRememberMe = () => remember;

/** Call before signing in; applies to the session that sign-in creates. */
export function setRememberMe(value: boolean): void {
  remember = value;
  try {
    localStorage.setItem(REMEMBER_KEY, String(value));
  } catch {
    /* private mode: the choice lasts for this visit */
  }
}

/** Follows "Remember me": localStorage when remembered, sessionStorage otherwise. */
export const sessionStore = {
  getItem(k: string): string | null {
    try {
      return localStorage.getItem(k) ?? sessionStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem(k: string, v: string): void {
    try {
      const [keep, drop] = remember ? [localStorage, sessionStorage] : [sessionStorage, localStorage];
      keep.setItem(k, v);
      drop.removeItem(k);
    } catch {
      /* storage unavailable: the session stays in memory */
    }
  },
  removeItem(k: string): void {
    try {
      localStorage.removeItem(k);
      sessionStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  },
};

export const AUTH_KEY = 'chain-wallet:auth';

export const supabase: SupabaseClient | null = REMOTE
  ? createClient(url!, key!, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: AUTH_KEY, storage: sessionStore },
    })
  : null;
