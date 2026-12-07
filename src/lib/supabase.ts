import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

/**
 * True when the app talks to the Supabase backend. Without VITE_SUPABASE_* the app runs as the
 * original browser-only demo (data in localStorage, demo accounts, no passwords).
 */
export const REMOTE = Boolean(url && key);

export const supabase: SupabaseClient | null = REMOTE
  ? createClient(url!, key!, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'chain-wallet:auth' } })
  : null;
