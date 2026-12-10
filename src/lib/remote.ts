/**
 * Backend mode. Supabase Auth handles accounts; every change is a Postgres function (see
 * supabase/migrations) that validates and locks rows server-side. After each change, and whenever
 * Realtime reports one, the app reloads its view with get_state() into the same store the UI reads.
 */
import type { AppState, Result } from '../types';
import { appUrl } from './config';
import { emptyState, getState, setState } from './store';
import { AUTH_KEY, sessionStore, setRememberMe, supabase } from './supabase';

const sb = () => supabase!;
const TABLES = ['profiles', 'holdings', 'deposits', 'withdrawals', 'kyc_requests', 'investments', 'transactions', 'notifications', 'settings'];

let currentUid: string | null = null;
let inflight: Promise<void> | null = null;
let again = false;
let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

type ServerState = Omit<AppState, 'version' | 'session'> & { adminUnlocked: boolean; isAdmin: boolean };

function apply(data: ServerState | null) {
  if (!data || !currentUid) {
    setState(() => emptyState(false));
    clearCache();
    return;
  }
  const { adminUnlocked, isAdmin, ...rest } = data;
  setState((s) => ({ ...s, ...rest, session: { userId: currentUid, adminUnlocked, isAdmin, booting: false } }));
  saveCache(currentUid, data);
}

// ---------------------------------------------------------------- start-up cache
// The first get_state() can take seconds on a slow link, so the last copy is kept on this device
// (in the same storage as the sign-in, so "Remember me" off means it goes when the tab closes) and
// shown at once while fresh data loads. Display only: every change is still checked by the server.
// The admin view holds other people's data, so it is never cached.

const CACHE_KEY = 'chain-wallet:cache';
const CACHE_VERSION = 1;

interface Cached {
  v: number;
  uid: string;
  data: ServerState;
}

function saveCache(uid: string, data: ServerState) {
  if (data.adminUnlocked) return clearCache();
  try {
    sessionStore.setItem(CACHE_KEY, JSON.stringify({ v: CACHE_VERSION, uid, data } satisfies Cached));
  } catch {
    /* storage full: start-up just waits for the server */
  }
}

function clearCache() {
  sessionStore.removeItem(CACHE_KEY);
}

/** Show the cached account if it belongs to the saved sign-in. */
function restoreCache() {
  try {
    const uid: string | undefined = JSON.parse(sessionStore.getItem(AUTH_KEY) ?? 'null')?.user?.id;
    const cached: Cached | null = JSON.parse(sessionStore.getItem(CACHE_KEY) ?? 'null');
    if (!uid || !cached || cached.v !== CACHE_VERSION || cached.uid !== uid || cached.data.adminUnlocked) return;
    const { adminUnlocked: _a, isAdmin, ...rest } = cached.data;
    setState((s) => ({ ...s, ...rest, session: { userId: uid, adminUnlocked: false, isAdmin, booting: false } }));
  } catch {
    clearCache();
  }
}

/** Reload everything the signed-in user (or unlocked admin) can see. Calls made meanwhile are merged. */
export function refresh(): Promise<void> {
  if (inflight) {
    again = true;
    return inflight;
  }
  inflight = (async () => {
    do {
      again = false;
      const { data, error } = await sb().rpc('get_state');
      if (error) {
        console.warn('get_state failed', error.message);
        if (getState().session.booting) setState((s) => ({ ...s, session: { ...s.session, booting: false } }));
        break;
      }
      apply(data as ServerState | null);
    } while (again);
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

const scheduleRefresh = () => {
  clearTimeout(timer);
  timer = setTimeout(() => void refresh(), 250);
};

function listen(uid: string | null) {
  if (channel) {
    void sb().removeChannel(channel);
    channel = null;
  }
  if (!uid) return;
  channel = sb().channel(`cw-${uid}`);
  // RLS decides which rows each user hears about: their own, or everything for an unlocked admin.
  for (const table of TABLES) channel.on('postgres_changes', { event: '*', schema: 'public', table }, scheduleRefresh);
  channel.subscribe();
}

/** Signed-out screens (sign-up bonus, etc.) still show the real settings. */
async function loadPublicSettings() {
  const { data } = await sb().from('settings').select('*').eq('id', 1).maybeSingle();
  if (!data || currentUid) return;
  setState((s) => ({
    ...s,
    settings: {
      cardFee: Number(data.card_fee),
      cardPromoFree: data.card_promo_free,
      earnRatePct: Number(data.earn_rate_pct),
      earnPeriodDays: data.earn_period_days,
      seasonLabel: data.season_label,
      minWithdrawalUsd: Number(data.min_withdrawal_usd),
      swapFeePct: Number(data.swap_fee_pct),
      signupBonusUsd: Number(data.signup_bonus_usd),
      referralRewardUsd: Number(data.referral_reward_usd),
    },
  }));
}

let started = false;
export function initRemote() {
  if (started || !supabase) return;
  started = true;
  restoreCache();
  sb().auth.onAuthStateChange((event, session) => {
    const uid = session?.user?.id ?? null;
    if (uid !== currentUid) {
      currentUid = uid;
      listen(uid);
    }
    if (!uid) {
      setState(() => emptyState(false));
      clearCache();
      void loadPublicSettings();
      return;
    }
    if (event === 'TOKEN_REFRESHED') return;
    // Supabase advises not to await its own calls inside this callback.
    setTimeout(() => void refresh(), 0);
  });
  window.addEventListener('focus', () => currentUid && scheduleRefresh());
  // Safety net in case a Realtime event is missed (e.g. the laptop slept).
  setInterval(() => currentUid && document.visibilityState === 'visible' && void refresh(), 60_000);
}

// ---------------------------------------------------------------- calling the server

const OFFLINE = 'Couldn’t reach the server. Check your connection and try again.';

function friendly(e: { message?: string; code?: string } | null | undefined): string {
  const msg = e?.message ?? '';
  if (!msg || /fetch|network|Failed to/i.test(msg)) return OFFLINE;
  return msg;
}

/** Run a database function; on success reload state and pass its message to the toast. */
export async function call<T = undefined>(fn: string, args?: Record<string, unknown>): Promise<Result<T>> {
  const { data, error } = await sb().rpc(fn, args);
  if (error) return { ok: false, error: friendly(error) };
  await refresh();
  const d = data as { message?: string } | null;
  return { ok: true, data: data as T, message: d?.message };
}

// ---------------------------------------------------------------- identity documents

const KYC_BUCKET = 'kyc-documents';
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif', 'application/pdf': 'pdf' };

/** Upload a verification file to the user's private folder. Returns its storage path. */
export async function uploadKycFile(file: File, kind: 'doc' | 'selfie'): Promise<Result<string>> {
  const { data: auth } = await sb().auth.getUser();
  if (!auth.user) return { ok: false, error: 'Sign in again to continue.' };
  const path = `${auth.user.id}/${crypto.randomUUID()}-${kind}.${EXT[file.type] ?? 'bin'}`;
  const { error } = await sb().storage.from(KYC_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) {
    const msg = error.message ?? '';
    if (/size|too large|exceed/i.test(msg)) return { ok: false, error: 'Files must be under 8 MB.' };
    if (/mime|type/i.test(msg)) return { ok: false, error: 'Upload a photo (JPG, PNG, WebP, HEIC) or PDF.' };
    if (/row-level|policy|unauthorized|403/i.test(msg)) return { ok: false, error: 'Upload refused. You may have reached the limit of 10 files; contact support.' };
    return { ok: false, error: friendly(error) };
  }
  return { ok: true, data: path };
}

/** A link to a verification file that works for 5 minutes. Only an unlocked admin gets one. */
export async function kycFileUrl(path: string): Promise<Result<string>> {
  const { data, error } = await sb().storage.from(KYC_BUCKET).createSignedUrl(path, 300);
  if (error || !data?.signedUrl) return { ok: false, error: error ? 'You can’t open this file. Unlock the admin dashboard again, or it may have been deleted.' : OFFLINE };
  return { ok: true, data: data.signedUrl };
}

// ---------------------------------------------------------------- accounts

const AUTH_ERRORS: [RegExp, string][] = [
  [/invalid login credentials/i, 'Wrong email or password.'],
  [/email not confirmed/i, 'Confirm your email first. Check your inbox for the link we sent.'],
  [/already registered|already been registered|user_already_exists/i, 'An account already uses that email. Sign in instead.'],
  [/not authorized|email_address_not_authorized/i, 'Sign-ups are paused while email delivery is being set up. Please try again later.'],
  [/rate limit|too many/i, 'Too many attempts. Wait a few minutes and try again.'],
  [/password/i, 'Choose a stronger password: at least 8 characters.'],
];

function authError(e: { message?: string; code?: string }): string {
  const text = `${e.code ?? ''} ${e.message ?? ''}`;
  return AUTH_ERRORS.find(([re]) => re.test(text))?.[1] ?? friendly(e);
}

export async function signInWithPassword(email: string, password: string, remember = true): Promise<Result> {
  if (!password) return { ok: false, error: 'Enter your password.' };
  setRememberMe(remember);
  const { data, error } = await sb().auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  if (error) return { ok: false, error: authError(error) };
  currentUid = data.user.id;
  await refresh();
  const name = getState().users.find((u) => u.id === data.user.id)?.name ?? '';
  return { ok: true, message: name ? `Welcome back, ${name.split(' ')[0]}` : 'Signed in' };
}

export interface RemoteSignUp {
  name: string;
  email: string;
  password: string;
  gender: string;
  referralCode?: string;
}

/** Creates the account. The database trigger sets up the profile, bonus and referral link. */
export async function signUp(input: RemoteSignUp): Promise<Result<{ needsConfirmation: boolean }>> {
  if (input.password.length < 8) return { ok: false, error: 'Use at least 8 characters for your password.' };
  const { data, error } = await sb().auth.signUp({
    email: input.email.trim().toLowerCase(),
    password: input.password,
    options: {
      data: { name: input.name.trim().replace(/\s+/g, ' '), gender: input.gender, referral_code: input.referralCode?.trim().toUpperCase() || undefined },
      emailRedirectTo: appUrl(),
    },
  });
  if (error) return { ok: false, error: authError(error) };
  // With "Confirm email" on, Supabase returns a user with no identities for an address that's taken.
  if (data.user && data.user.identities?.length === 0) return { ok: false, error: 'An account already uses that email. Sign in instead.' };
  if (!data.session) return { ok: true, data: { needsConfirmation: true }, message: 'Check your email to confirm your account.' };
  currentUid = data.user!.id;
  await refresh();
  const bonus = getState().settings.signupBonusUsd;
  const first = input.name.trim().split(' ')[0];
  return { ok: true, data: { needsConfirmation: false }, message: bonus > 0 ? `Welcome, ${first}! $${bonus} is in your wallet.` : `Welcome, ${first}!` };
}

export async function signOut(): Promise<Result> {
  await sb().rpc('admin_lock'); // end any admin session too
  const { error } = await sb().auth.signOut();
  if (error) return { ok: false, error: friendly(error) };
  return { ok: true, message: 'Signed out' };
}

export async function changeEmail(email: string): Promise<Result> {
  const { error } = await sb().auth.updateUser({ email: email.trim().toLowerCase() }, { emailRedirectTo: appUrl('profile') });
  if (error) return { ok: false, error: authError(error) };
  return { ok: true, message: 'Check your new inbox to confirm the change.' };
}

export async function unlockAdmin(passcode: string): Promise<Result> {
  const { data, error } = await sb().rpc('admin_unlock', { p_passcode: passcode });
  if (error) return { ok: false, error: friendly(error) };
  const r = data as { ok: boolean; error?: string; message?: string };
  if (!r.ok) return { ok: false, error: r.error ?? 'Incorrect admin passcode.' };
  await refresh();
  return { ok: true, message: r.message };
}

export async function lockAdmin(): Promise<void> {
  await sb().rpc('admin_lock');
  await refresh();
}

// ---------------------------------------------------------------- lookups

export async function referrerName(code: string): Promise<string | undefined> {
  const { data } = await sb().rpc('referrer_name', { p_code: code });
  return (data as string | null) ?? undefined;
}

export interface RecipientPreview {
  name: string;
  gender?: 'male' | 'female';
  avatar?: string;
  active: boolean;
  self: boolean;
}

export async function lookupRecipient(email: string): Promise<RecipientPreview | null> {
  const { data } = await sb().rpc('lookup_recipient', { p_email: email });
  return (data as RecipientPreview | null) ?? null;
}

// ---------------------------------------------------------------- trades (priced on the server)

export async function trade(from: string, to: string, amount: number, prices: Record<string, number>): Promise<Result> {
  const { data, error } = await sb().functions.invoke('trade', {
    body: {
      from,
      to,
      amount,
      expectedPriceFrom: from === 'usd' ? 1 : prices[from],
      expectedPriceTo: to === 'usd' ? 1 : prices[to],
    },
  });
  if (error) {
    let message = OFFLINE;
    try {
      const body = await (error as { context?: Response }).context?.json();
      if (body?.error) message = body.error;
    } catch {
      /* keep the generic message */
    }
    return { ok: false, error: message };
  }
  await refresh();
  return { ok: true, message: (data as { message?: string })?.message };
}
