/**
 * All state mutations live here. Each action is async and returns a Result so the UI can
 * show a spinner and a toast. With VITE_SUPABASE_* set, each action calls the Supabase backend
 * (./remote.ts) instead of changing the browser-only demo store.
 */
import type {
  AppNotification,
  AppState,
  AssetId,
  Broadcast,
  BroadcastAudience,
  Deposit,
  DepositMethod,
  DocType,
  Gender,
  KycRequest,
  Result,
  Settings,
  Transaction,
  Transfer,
  User,
  UserPrefs,
  Withdrawal,
} from '../types';
import { coinMeta } from './coins';
import { LIMITS, needsVerification } from './config';
import { positionValue } from './earn';
import { EMAIL_RE, roundCoin, roundUsd, sleep, uid, usdLabel } from './format';
import { simulatePayout } from './hotWallet';
import { makeReferralCode, newUserRecord } from './seed';
import { getState, setState } from './store';
import * as R from './remote';

const SPEND_RANGE = `${usdLabel(LIMITS.spendLimitMinUsd)} and ${usdLabel(LIMITS.spendLimitMaxUsd)}`;
import { REMOTE } from './supabase';

const NETWORK_DELAY = 650;
const fail = (error: string): Result => ({ ok: false, error });

// ---------------------------------------------------------------- helpers

function findUser(s: AppState, id: string | null | undefined): User | undefined {
  return s.users.find((u) => u.id === id);
}

function patchUser(s: AppState, id: string, fn: (u: User) => User): AppState {
  return { ...s, users: s.users.map((u) => (u.id === id ? fn(u) : u)) };
}

function tx(t: Omit<Transaction, 'id' | 'createdAt'> & { createdAt?: number }): Transaction {
  return { id: uid('t_'), createdAt: Date.now(), ...t };
}

function notify(userId: string, title: string, body: string, tone: AppNotification['tone'] = 'info'): AppNotification {
  return { id: uid('n_'), userId, title, body, tone, read: false, createdAt: Date.now() };
}

function audit(s: AppState, action: string, target: string): AppState {
  return { ...s, audit: [{ id: uid('a_'), at: Date.now(), action, target }, ...s.audit].slice(0, 200) };
}

function assetLabel(asset: AssetId): string {
  return asset === 'usd' ? 'USD' : coinMeta(asset)?.symbol ?? asset.toUpperCase();
}

function balanceOf(u: User, asset: AssetId): number {
  return asset === 'usd' ? u.usd : u.holdings[asset] ?? 0;
}

function adjust(u: User, asset: AssetId, delta: number): User {
  if (asset === 'usd') return { ...u, usd: roundUsd(u.usd + delta) };
  const next = roundCoin((u.holdings[asset] ?? 0) + delta);
  const holdings = { ...u.holdings };
  if (next <= 0) delete holdings[asset];
  else holdings[asset] = next;
  return { ...u, holdings };
}

function activeUser(userId: string): { user?: User; error?: string } {
  const user = findUser(getState(), userId);
  if (!user) return { error: 'Account not found. Please sign in again.' };
  if (user.status === 'suspended') return { error: 'This account is suspended. Contact support to resolve it.' };
  return { user };
}

/** Pay the referrer of `userId` once, after that user is verified. Suspended referrers aren't paid. */
function payReferralReward(s: AppState, userId: string): AppState {
  const friend = findUser(s, userId);
  const referrer = findUser(s, friend?.referredBy);
  const reward = roundUsd(s.settings.referralRewardUsd ?? 0);
  if (!friend || !referrer || friend.referralRewardedAt || reward <= 0 || referrer.status !== 'active') return s;
  const first = friend.name.split(' ')[0];
  return audit(
    {
      ...patchUser(patchUser(s, friend.id, (u) => ({ ...u, referralRewardedAt: Date.now() })), referrer.id, (u) => adjust(u, 'usd', reward)),
      transactions: [
        tx({ userId: referrer.id, type: 'referral', title: 'Referral reward', detail: `${friend.name} verified their identity`, usd: reward, status: 'completed', refId: friend.id }),
        ...s.transactions,
      ],
      notifications: [notify(referrer.id, 'You earned a referral reward', `${first} verified their identity, so ${usdLabel(reward)} was added to your wallet.`, 'success'), ...s.notifications],
    },
    'Referral reward paid',
    `${usdLabel(reward)} → ${referrer.email} for ${friend.email}`,
  );
}

// ---------------------------------------------------------------- session

export async function signIn(userId: string): Promise<Result> {
  if (REMOTE) return fail('Sign in with your email and password.');
  await sleep(400);
  const user = findUser(getState(), userId);
  if (!user) return fail('Account not found.');
  setState((s) => ({ ...s, session: { ...s.session, userId } }));
  return { ok: true, message: `Welcome back, ${user.name.split(' ')[0]}` };
}


/** Find the account for an email address (demo sign-in: no passwords until a real backend exists). */
export async function signInWithEmail(email: string, password = '', remember = true): Promise<Result> {
  const e = email.trim().toLowerCase();
  if (!EMAIL_RE.test(e)) return fail('Enter a valid email address.');
  if (REMOTE) return R.signInWithPassword(e, password, remember);
  const user = getState().users.find((u) => u.email.toLowerCase() === e);
  if (!user) return fail('No account uses that email. Create one instead.');
  return signIn(user.id);
}

/** First name behind a referral code, for the sign-up form (works in both modes). */
export async function lookupReferrer(code: string): Promise<string | undefined> {
  const c = code.trim().toUpperCase();
  if (c.length < 4) return undefined;
  if (REMOTE) return R.referrerName(c);
  return referrerFor(c)?.name.split(' ')[0];
}

/** The account a referral code belongs to, if any. */
export function referrerFor(code: string | null | undefined): User | undefined {
  const c = code?.trim().toUpperCase();
  return c ? getState().users.find((u) => u.referralCode === c) : undefined;
}

export interface RegisterInput {
  name: string;
  email: string;
  gender?: Gender;
  referralCode?: string;
  /** Backend mode only (the demo has no passwords). */
  password?: string;
}

/** Create an account, credit the sign-up bonus, link the referrer, and sign the new user in. */
export async function registerUser(input: RegisterInput): Promise<Result<{ needsConfirmation: boolean }>> {
  const name = input.name.trim().replace(/\s+/g, ' ');
  const email = input.email.trim().toLowerCase();
  const code = input.referralCode?.trim().toUpperCase();
  if (name.length < 2) return fail('Enter your full name.');
  if (!EMAIL_RE.test(email)) return fail('Enter a valid email address.');
  if (input.gender !== 'male' && input.gender !== 'female') return fail('Choose male or female for your profile character.');
  if (REMOTE) return R.signUp({ name, email, password: input.password ?? '', gender: input.gender, referralCode: code });
  await sleep(NETWORK_DELAY);
  const state = getState();
  if (state.users.some((u) => u.email.toLowerCase() === email)) return fail('An account already uses that email. Sign in instead.');
  const referrer = code ? referrerFor(code) : undefined;
  if (code && !referrer) return fail('That referral code isn’t valid. Check it, or leave the field empty.');

  const bonus = Math.max(0, state.settings.signupBonusUsd ?? 0);
  const reward = Math.max(0, state.settings.referralRewardUsd ?? 0);
  const user = newUserRecord({
    id: uid('u_'),
    name,
    email,
    usd: bonus,
    gender: input.gender,
    referredBy: referrer?.id,
    referralCode: makeReferralCode(name, state.users.map((u) => u.referralCode)),
  });
  const first = name.split(' ')[0];
  setState((s) =>
    audit(
      {
        ...s,
        session: { ...s.session, userId: user.id },
        users: [...s.users, user],
        transactions:
          bonus > 0
            ? [tx({ userId: user.id, type: 'bonus', title: 'Welcome bonus', detail: 'Free credit for joining Chain Wallet', usd: bonus, status: 'completed' }), ...s.transactions]
            : s.transactions,
        notifications: [
          notify(
            user.id,
            `Welcome, ${first}`,
            bonus > 0 ? `${usdLabel(bonus)} has been added to your wallet. Verify your identity to unlock withdrawals.` : 'Verify your identity to unlock withdrawals.',
            'success',
          ),
          ...(referrer
            ? [notify(referrer.id, `${first} joined with your code`, reward > 0 ? `You’ll get ${usdLabel(reward)} when they verify their identity.` : 'Thanks for spreading the word.', 'info')]
            : []),
          ...s.notifications,
        ],
      },
      'User registered',
      `${email}${referrer ? ` · referred by ${referrer.email}` : ''}${bonus > 0 ? ` · bonus ${usdLabel(bonus)}` : ''}`,
    ),
  );
  return { ok: true, message: bonus > 0 ? `Welcome, ${first}! ${usdLabel(bonus)} is in your wallet.` : `Welcome, ${first}!` };
}

export async function signOut(): Promise<Result> {
  if (REMOTE) return R.signOut();
  await sleep(300);
  setState((s) => ({ ...s, session: { userId: null, adminUnlocked: false } }));
  return { ok: true, message: 'Signed out' };
}

export async function unlockAdmin(passcode: string): Promise<Result> {
  if (REMOTE) return R.unlockAdmin(passcode);
  await sleep(500);
  const expected = import.meta.env.VITE_ADMIN_PASSCODE || 'admin';
  if (passcode !== expected) return fail('Incorrect admin passcode.');
  setState((s) => ({ ...s, session: { ...s.session, adminUnlocked: true } }));
  return { ok: true, message: 'Admin console unlocked' };
}

export function lockAdmin(): void {
  if (REMOTE) return void R.lockAdmin();
  setState((s) => ({ ...s, session: { ...s.session, adminUnlocked: false } }));
}

// ---------------------------------------------------------------- profile

export async function updateProfile(userId: string, data: { name: string; email: string; phone?: string }): Promise<Result> {
  if (data.name.trim().length < 2) return fail('Please enter your name.');
  const email = data.email.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return fail('Please enter a valid email address.');
  if (REMOTE) {
    const r = await R.call('update_profile', { p_name: data.name, p_phone: data.phone ?? null });
    if (!r.ok || email === getState().users.find((u) => u.id === userId)?.email) return r;
    // Email changes go through Supabase Auth, which confirms the new address first.
    const e = await R.changeEmail(email);
    return e.ok ? { ok: true, message: `Saved. ${e.message}` } : e;
  }
  await sleep(NETWORK_DELAY);
  if (getState().users.some((u) => u.id !== userId && u.email.toLowerCase() === email)) return fail('Another account already uses that email.');
  setState((s) => patchUser(s, userId, (u) => ({ ...u, name: data.name.trim().replace(/\s+/g, ' '), email, phone: data.phone?.trim() || undefined })));
  return { ok: true, message: 'Personal information saved' };
}

/**
 * Change the profile picture: `avatar` is an uploaded image (data URL) or null to go back
 * to the character; `gender` switches which character is shown.
 */
export async function updateAvatar(userId: string, patch: { avatar?: string | null; gender?: Gender }): Promise<Result> {
  if (patch.avatar && !/^data:image\/(png|jpeg|webp);base64,/.test(patch.avatar)) return fail('That file isn’t a supported image.');
  if (patch.avatar && patch.avatar.length > 400_000) return fail('That image is too large. Try a smaller one.');
  if (REMOTE) return R.call('update_avatar', { p_avatar: patch.avatar ?? null, p_clear: patch.avatar === null, p_gender: patch.gender ?? null });
  await sleep(300);
  setState((s) =>
    patchUser(s, userId, (u) => ({
      ...u,
      ...(patch.avatar !== undefined ? { avatar: patch.avatar ?? undefined } : {}),
      ...(patch.gender ? { gender: patch.gender } : {}),
    })),
  );
  return { ok: true, message: patch.avatar ? 'Profile photo updated' : patch.avatar === null ? 'Photo removed' : 'Profile character updated' };
}

export async function updatePrefs(userId: string, patch: Partial<UserPrefs>, message = 'Preferences saved'): Promise<Result> {
  if (REMOTE) return R.call('update_prefs', { p_patch: patch, p_message: message });
  await sleep(300);
  setState((s) => patchUser(s, userId, (u) => ({ ...u, prefs: { ...u.prefs, ...patch } })));
  return { ok: true, message };
}

export function markNotificationsRead(userId: string): void {
  if (REMOTE) return void R.call('mark_notifications_read');
  setState((s) => ({ ...s, notifications: s.notifications.map((n) => (n.userId === userId ? { ...n, read: true } : n)) }));
}

export async function connectWallet(userId: string, address: string | undefined): Promise<Result> {
  if (REMOTE) return R.call('connect_wallet', { p_address: address ?? null });
  setState((s) => patchUser(s, userId, (u) => ({ ...u, connectedWallet: address })));
  return { ok: true, message: address ? 'Wallet connected' : 'Wallet disconnected' };
}

// ---------------------------------------------------------------- verification (KYC)

export interface KycInput {
  fullName: string;
  dob: string;
  country: string;
  address: string;
  docType: DocType;
  docNumber: string;
  docFileName: string;
  selfieFileName?: string;
  /** The files themselves; uploaded to private storage when using the backend. */
  docFile?: File;
  selfieFile?: File;
}

export async function submitKyc(userId: string, input: KycInput): Promise<Result> {
  if (REMOTE) {
    if (!input.docFile) return fail('Upload a photo of your document.');
    if (!input.selfieFile) return fail('Upload a selfie holding your document.');
    const doc = await R.uploadKycFile(input.docFile, 'doc');
    if (!doc.ok) return fail(doc.error);
    const selfie = await R.uploadKycFile(input.selfieFile, 'selfie');
    if (!selfie.ok) return fail(selfie.error);
    return R.call('submit_kyc', {
      p_full_name: input.fullName,
      p_dob: input.dob,
      p_country: input.country,
      p_address: input.address,
      p_doc_type: input.docType,
      p_doc_number: input.docNumber,
      p_doc_file_name: input.docFileName,
      p_selfie_file_name: input.selfieFileName ?? null,
      p_doc_path: doc.data,
      p_selfie_path: selfie.data,
    });
  }
  await sleep(900);
  const { user, error } = activeUser(userId);
  if (!user) return fail(error!);
  if (user.kyc === 'verified') return fail('Your identity is already verified.');
  if (user.kyc === 'pending') return fail('Your verification is already under review.');
  const { docFile, selfieFile, ...fields } = input;
  void docFile;
  void selfieFile;
  const req: KycRequest = { id: uid('k_'), userId, ...fields, status: 'pending', createdAt: Date.now() };
  setState((s) => ({
    ...patchUser(s, userId, (u) => ({ ...u, kyc: 'pending' })),
    kyc: [req, ...s.kyc],
    notifications: [notify(userId, 'Verification submitted', 'We’re reviewing your documents. This usually takes under 24 hours.'), ...s.notifications],
  }));
  return { ok: true, message: 'Verification submitted for review' };
}

// ---------------------------------------------------------------- deposits

export interface DepositInput {
  method: DepositMethod;
  asset: AssetId;
  amount: number;
  usdValue: number;
  reference?: string;
  network?: string;
}

export async function requestDeposit(userId: string, input: DepositInput): Promise<Result<Deposit>> {
  if (REMOTE)
    return R.call('request_deposit', { p_method: input.method, p_asset: input.asset, p_amount: input.amount, p_usd_value: input.usdValue, p_reference: input.reference ?? null, p_network: input.network ?? null }) as Promise<Result<Deposit>>;
  const { user, error } = activeUser(userId);
  if (!user) return { ok: false, error: error! };
  if (!(input.amount > 0)) return { ok: false, error: 'Enter an amount greater than zero.' };
  if (input.method === 'card' && input.amount < LIMITS.cardDepositMinUsd) return { ok: false, error: `Minimum card deposit is ${usdLabel(LIMITS.cardDepositMinUsd)}.` };
  if (input.method === 'card' && input.amount > LIMITS.cardDepositMaxUsd) return { ok: false, error: `Maximum per card deposit is ${usdLabel(LIMITS.cardDepositMaxUsd)}.` };
  await sleep(NETWORK_DELAY + 300);
  const dep: Deposit = { id: uid('d_'), userId, status: 'pending', createdAt: Date.now(), ...input };
  const label = input.method === 'card' ? 'Bank card' : input.method === 'wallet' ? 'Connected wallet' : 'Crypto transfer';
  setState((s) => ({
    ...s,
    deposits: [dep, ...s.deposits],
    transactions: [
      tx({ userId, type: 'deposit', title: `Deposit · ${label}`, detail: `${input.asset === 'usd' ? '' : `${input.amount} ${assetLabel(input.asset)} · `}Awaiting admin approval`, usd: input.usdValue, status: 'pending', refId: dep.id }),
      ...s.transactions,
    ],
  }));
  return { ok: true, data: dep, message: 'Deposit submitted. We’ll credit it once it’s approved.' };
}

// ---------------------------------------------------------------- withdrawals & sends

export interface WithdrawalInput {
  asset: AssetId;
  amount: number;
  usdValue: number;
  destination: string;
  kind: 'bank' | 'crypto';
  network?: string;
}

export async function requestWithdrawal(userId: string, input: WithdrawalInput): Promise<Result<Withdrawal>> {
  if (REMOTE)
    return R.call('request_withdrawal', { p_asset: input.asset, p_amount: input.amount, p_usd_value: input.usdValue, p_destination: input.destination, p_kind: input.kind, p_network: input.network ?? null }) as Promise<Result<Withdrawal>>;
  await sleep(NETWORK_DELAY + 300);
  const { user, error } = activeUser(userId);
  if (!user) return { ok: false, error: error! };
  if (!(input.amount > 0)) return { ok: false, error: 'Enter an amount greater than zero.' };
  const { minWithdrawalUsd } = getState().settings;
  if (input.usdValue < minWithdrawalUsd) return { ok: false, error: `Minimum withdrawal is $${minWithdrawalUsd}.` };
  if (needsVerification(user.kyc, input.usdValue)) return { ok: false, error: 'Verify your identity to withdraw more than $4,999.' };
  if (input.amount > balanceOf(user, input.asset) + 1e-9) return { ok: false, error: 'Insufficient balance.' };
  if (!input.destination.trim()) return { ok: false, error: 'Add a destination.' };
  const w: Withdrawal = { id: uid('w_'), userId, status: 'pending', createdAt: Date.now(), ...input, destination: input.destination.trim() };
  setState((s) => ({
    // Funds are held (debited) while the request is reviewed; a rejection refunds them.
    ...patchUser(s, userId, (u) => adjust(u, input.asset, -input.amount)),
    withdrawals: [w, ...s.withdrawals],
    transactions: [
      tx({ userId, type: input.kind === 'crypto' ? 'send' : 'withdrawal', title: input.kind === 'crypto' ? `Send ${assetLabel(input.asset)}` : 'Withdrawal to bank', detail: 'Pending admin approval', usd: -input.usdValue, status: 'pending', refId: w.id }),
      ...s.transactions,
    ],
  }));
  return { ok: true, data: w, message: 'Withdrawal requested. Funds are on hold until it’s approved.' };
}

/** The Chain Wallet account an email belongs to, if any (for the Send sheet's recipient preview). */
export function userByEmail(email: string): User | undefined {
  const e = email.trim().toLowerCase();
  return e ? getState().users.find((u) => u.email.toLowerCase() === e) : undefined;
}

/** Recipient preview for the Send sheet (async so it works against the backend too). */
export async function lookupRecipient(email: string, selfId: string): Promise<R.RecipientPreview | null> {
  if (REMOTE) return R.lookupRecipient(email);
  const u = userByEmail(email);
  return u ? { name: u.name, gender: u.gender, avatar: u.avatar, active: u.status === 'active', self: u.id === selfId } : null;
}

export interface TransferInput {
  email: string;
  asset: AssetId;
  amount: number;
  usdValue: number;
  note?: string;
}

/**
 * Instant in-app transfer to another Chain Wallet user, found by email. It never leaves the
 * platform, so no admin approval is needed. Sending more than $4,999 needs a verified identity.
 */
export async function transferToUser(senderId: string, input: TransferInput): Promise<Result<{ id: string }>> {
  if (REMOTE) return R.call<{ id: string }>('transfer_to_user', { p_email: input.email, p_asset: input.asset, p_amount: input.amount, p_usd_value: input.usdValue, p_note: input.note ?? null });
  await sleep(NETWORK_DELAY);
  const { user: sender, error } = activeUser(senderId);
  if (!sender) return fail(error!);
  const email = input.email.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return fail('Enter the recipient’s email address.');
  const recipient = userByEmail(email);
  if (!recipient) return fail('No Chain Wallet account uses that email.');
  if (recipient.id === sender.id) return fail('You can’t send money to yourself.');
  if (recipient.status !== 'active') return fail('That account can’t receive money right now.');
  if (input.asset !== 'usd' && !coinMeta(input.asset)) return fail('Choose an asset to send.');
  const amount = input.asset === 'usd' ? roundUsd(input.amount) : roundCoin(input.amount);
  if (!(amount > 0)) return fail('Enter an amount greater than zero.');
  if (amount > balanceOf(sender, input.asset) + 1e-9) return fail(`Insufficient ${assetLabel(input.asset)} balance.`);
  const note = input.note?.trim().slice(0, 80) || undefined;
  const usd = input.asset === 'usd' ? amount : roundUsd(Math.max(0, input.usdValue));
  if (needsVerification(sender.kyc, usd)) return fail('Verify your identity to send more than $4,999.');
  const what = input.asset === 'usd' ? usdLabel(amount) : `${amount} ${assetLabel(input.asset)}`;
  const receipt: Transfer = {
    id: uid('tr_'),
    reference: `CW-${Math.random().toString(16).slice(2, 12).toUpperCase().padEnd(10, '0')}`,
    senderId: sender.id,
    recipientId: recipient.id,
    senderName: sender.name,
    senderEmail: sender.email,
    recipientName: recipient.name,
    recipientEmail: recipient.email,
    asset: input.asset,
    amount,
    usdValue: usd,
    note,
    createdAt: Date.now(),
  };
  setState((s) =>
    audit(
      {
        ...patchUser(patchUser(s, sender.id, (u) => adjust(u, input.asset, -amount)), recipient.id, (u) => adjust(u, input.asset, amount)),
        transfers: [receipt, ...(s.transfers ?? [])],
        transactions: [
          tx({ userId: recipient.id, type: 'transfer_in', title: `Received from ${sender.name}`, detail: note ?? (input.asset === 'usd' ? 'In-app transfer' : what), usd, status: 'completed', refId: receipt.id }),
          tx({ userId: sender.id, type: 'transfer_out', title: `Sent to ${recipient.name}`, detail: note ?? (input.asset === 'usd' ? 'In-app transfer' : what), usd: -usd, status: 'completed', refId: receipt.id }),
          ...s.transactions,
        ],
        notifications: [notify(recipient.id, 'Money received', `${sender.name} sent you ${what}${note ? `: “${note}”` : '.'}`, 'success'), ...s.notifications],
      },
      'In-app transfer',
      `${what} · ${sender.email} → ${recipient.email} · ${receipt.reference}`,
    ),
  );
  return { ok: true, data: { id: receipt.id }, message: `Sent ${what} to ${recipient.name.split(' ')[0]}` };
}

// ---------------------------------------------------------------- swap

export async function swapAssets(userId: string, from: AssetId, to: AssetId, amountFrom: number, prices: Record<string, number>): Promise<Result> {
  if (REMOTE) return R.trade(from, to, amountFrom, prices); // priced on the server
  await sleep(NETWORK_DELAY + 200);
  const { user, error } = activeUser(userId);
  if (!user) return fail(error!);
  if (from === to) return fail('Choose two different assets.');
  if (!(amountFrom > 0)) return fail('Enter an amount greater than zero.');
  if (amountFrom > balanceOf(user, from) + 1e-9) return fail(`Insufficient ${assetLabel(from)} balance.`);
  const pFrom = from === 'usd' ? 1 : prices[from];
  const pTo = to === 'usd' ? 1 : prices[to];
  if (!pFrom || !pTo) return fail('Live price unavailable. Try again in a moment.');
  const fee = getState().settings.swapFeePct / 100;
  const usd = amountFrom * pFrom;
  const amountTo = (usd * (1 - fee)) / pTo;
  setState((s) => ({
    ...patchUser(s, userId, (u) => adjust(adjust(u, from, -amountFrom), to, amountTo)),
    transactions: [
      tx({ userId, type: 'swap', title: from === 'usd' ? `Bought ${assetLabel(to)}` : to === 'usd' ? `Sold ${assetLabel(from)}` : `Swap ${assetLabel(from)} → ${assetLabel(to)}`, detail: `${roundCoin(amountTo)} ${assetLabel(to)} received`, usd: -usd * fee, status: 'completed' }),
      ...s.transactions,
    ],
  }));
  const message = from === 'usd' ? `Bought ${roundCoin(amountTo)} ${assetLabel(to)}` : to === 'usd' ? `Sold ${roundCoin(amountFrom)} ${assetLabel(from)} for $${roundUsd(amountTo).toLocaleString('en-US')}` : `Swapped to ${roundCoin(amountTo)} ${assetLabel(to)}`;
  return { ok: true, message };
}

// ---------------------------------------------------------------- earn

export async function invest(userId: string, amount: number): Promise<Result> {
  if (REMOTE) return R.call('invest', { p_amount: amount });
  await sleep(NETWORK_DELAY);
  const { user, error } = activeUser(userId);
  if (!user) return fail(error!);
  if (!(amount > 0)) return fail('Enter an amount greater than zero.');
  if (amount > user.usd + 1e-9) return fail('Amount is more than your wallet balance.');
  const { earnRatePct, earnPeriodDays, seasonLabel } = getState().settings;
  const principal = roundUsd(amount);
  setState((s) => ({
    ...patchUser(s, userId, (u) => adjust(u, 'usd', -principal)),
    investments: [{ id: uid('i_'), userId, principal, ratePct: earnRatePct, periodDays: earnPeriodDays, season: seasonLabel, startedAt: Date.now(), status: 'active' }, ...s.investments],
    transactions: [tx({ userId, type: 'invest', title: 'Staked', detail: `${earnRatePct}% every ${earnPeriodDays} days`, usd: 0, status: 'completed' }), ...s.transactions],
  }));
  return { ok: true, message: `Staked $${principal.toLocaleString()} at ${earnRatePct}% every ${earnPeriodDays} days` };
}

/** Withdraw `amount` (or everything when omitted) from a position back to the wallet balance. */
export async function redeem(userId: string, investmentId: string, amount?: number): Promise<Result> {
  if (REMOTE) return R.call('redeem', { p_investment: investmentId, p_amount: amount ?? null });
  await sleep(NETWORK_DELAY);
  const { user, error } = activeUser(userId);
  if (!user) return fail(error!);
  const inv = getState().investments.find((i) => i.id === investmentId && i.userId === userId && i.status === 'active');
  if (!inv) return fail('Investment not found.');
  const now = Date.now();
  const value = positionValue(inv, now);
  const take = amount === undefined ? value : Math.min(amount, value);
  if (!(take > 0)) return fail('Enter an amount greater than zero.');
  const full = value - take < 0.01;
  const paid = roundUsd(full ? value : take);
  setState((s) => ({
    ...patchUser(s, userId, (u) => adjust(u, 'usd', paid)),
    investments: s.investments.map((i) =>
      i.id !== investmentId
        ? i
        : full
          ? { ...i, status: 'closed', closedAt: now, payout: paid }
          : // Crystallise accrued interest into the remaining principal and keep the locked terms.
            { ...i, principal: roundUsd(value - take), startedAt: now },
    ),
    transactions: [tx({ userId, type: 'redeem', title: 'Unstaked', detail: full ? 'Stake closed' : 'Partial unstake', usd: 0, status: 'completed' }), ...s.transactions],
  }));
  return { ok: true, message: `$${paid.toLocaleString(undefined, { minimumFractionDigits: 2 })} returned to your wallet` };
}

// ---------------------------------------------------------------- card

export const CARD_SETTLEMENT_MS = 4000;

export function cardFee(settings: Settings): number {
  return settings.cardPromoFree ? 0 : settings.cardFee;
}

export async function payCardActivation(userId: string): Promise<Result> {
  if (REMOTE) return R.call('pay_card_activation');
  await sleep(NETWORK_DELAY);
  const { user, error } = activeUser(userId);
  if (!user) return fail(error!);
  if (user.card.status !== 'inactive') return fail('Card activation is already in progress.');
  const fee = cardFee(getState().settings);
  if (fee > user.usd) return fail(`You need at least $${fee.toFixed(2)} in your wallet. Add balance first.`);
  setState((s) => ({
    ...patchUser(s, userId, (u) => ({ ...adjust(u, 'usd', -fee), card: { ...u.card, status: 'pending', pendingSince: Date.now(), feePaid: fee } })),
    transactions: [tx({ userId, type: 'card_fee', title: 'Card activation', detail: fee === 0 ? 'Free (promo)' : 'One-time fee', usd: -fee, status: 'pending' }), ...s.transactions],
  }));
  return { ok: true, message: fee === 0 ? 'Promo applied. Activating your card…' : `Paid $${fee.toFixed(2)}. Confirming payment…` };
}

/** Called once the payment processor confirms (simulated by a timer in the Card page). */
export function finalizeCardActivation(userId: string): boolean {
  if (REMOTE) {
    void R.call('finalize_card_activation');
    return true;
  }
  const user = findUser(getState(), userId);
  if (!user || user.card.status !== 'pending') return false;
  setState((s) => ({
    ...patchUser(s, userId, (u) => ({ ...u, card: { ...u.card, status: 'active', activatedAt: Date.now(), pendingSince: undefined } })),
    transactions: s.transactions.map((t) => (t.userId === userId && t.type === 'card_fee' && t.status === 'pending' ? { ...t, status: 'completed' } : t)),
    notifications: [notify(userId, 'Your card is active', 'Your Chain Wallet virtual card is ready to use.', 'success'), ...s.notifications],
  }));
  return true;
}

export async function setCardFrozen(userId: string, frozen: boolean): Promise<Result> {
  if (REMOTE) return R.call('set_card_frozen', { p_frozen: frozen });
  const { user, error } = activeUser(userId);
  if (!user) return fail(error!);
  if (user.card.status !== 'active') return fail('Activate your card first.');
  await sleep(450);
  setState((s) => patchUser(s, userId, (u) => ({ ...u, card: { ...u.card, frozen } })));
  return { ok: true, message: frozen ? 'Card frozen' : 'Card unfrozen' };
}

export async function updateCardSettings(userId: string, patch: { spendLimit: number; onlinePayments: boolean }): Promise<Result> {
  await sleep(NETWORK_DELAY);
  if (!(patch.spendLimit >= LIMITS.spendLimitMinUsd && patch.spendLimit <= LIMITS.spendLimitMaxUsd)) return fail(`Spending limit must be between ${SPEND_RANGE}.`);
  if (REMOTE) return R.call('update_card_settings', { p_spend_limit: patch.spendLimit, p_online_payments: patch.onlinePayments });
  setState((s) => patchUser(s, userId, (u) => ({ ...u, card: { ...u.card, ...patch } })));
  return { ok: true, message: 'Card settings saved' };
}

// ================================================================ ADMIN

export async function reviewKyc(id: string, approve: boolean, note?: string): Promise<Result> {
  if (REMOTE) return R.call('review_kyc', { p_id: id, p_approve: approve, p_note: note ?? null });
  await sleep(NETWORK_DELAY);
  const req = getState().kyc.find((k) => k.id === id);
  if (!req || req.status !== 'pending') return fail('Request is no longer pending.');
  setState((s) => {
    const next = audit(
      {
        ...patchUser(s, req.userId, (u) => ({ ...u, kyc: approve ? 'verified' : 'rejected' })),
        kyc: s.kyc.map((k) => (k.id === id ? { ...k, status: approve ? 'approved' : 'rejected', reviewedAt: Date.now(), note } : k)),
        notifications: [
          approve
            ? notify(req.userId, 'Identity verified', 'You can now withdraw funds and send crypto.', 'success')
            : notify(req.userId, 'Verification rejected', note || 'Please resubmit clearer documents.', 'error'),
          ...s.notifications,
        ],
      },
      approve ? 'KYC approved' : 'KYC rejected',
      req.fullName,
    );
    return approve ? payReferralReward(next, req.userId) : next;
  });
  return { ok: true, message: approve ? 'User verified' : 'Verification rejected' };
}

/**
 * Approve or reject a deposit. `receivedAmount` is what actually arrived (checked on the block
 * explorer); leave it out to credit the amount the user entered.
 */
export async function reviewDeposit(id: string, approve: boolean, note?: string, receivedAmount?: number): Promise<Result> {
  if (REMOTE) return R.call('review_deposit', { p_id: id, p_approve: approve, p_note: note ?? null, p_amount: receivedAmount ?? null });
  await sleep(NETWORK_DELAY);
  const dep = getState().deposits.find((d) => d.id === id);
  if (!dep || dep.status !== 'pending') return fail('Deposit is no longer pending.');
  let amount = dep.amount;
  if (approve && receivedAmount !== undefined) {
    if (!Number.isFinite(receivedAmount)) return fail('Enter a valid amount.');
    amount = dep.asset === 'usd' ? roundUsd(receivedAmount) : roundCoin(receivedAmount);
    if (!(amount > 0)) return fail('Enter an amount greater than zero.');
  }
  const changed = amount !== dep.amount;
  const usdValue = changed ? roundUsd((dep.usdValue * amount) / dep.amount) : dep.usdValue;
  const fmt = (n: number) => (dep.asset === 'usd' ? usdLabel(n) : `${n} ${assetLabel(dep.asset)}`);
  const finalNote = note || (changed ? `User reported ${fmt(dep.amount)}; ${fmt(amount)} received.` : undefined);
  setState((s) => {
    let next: AppState = {
      ...s,
      deposits: s.deposits.map((d) => (d.id === id ? { ...d, status: approve ? 'approved' : 'rejected', reviewedAt: Date.now(), note: finalNote, amount, usdValue } : d)),
      transactions: s.transactions.map((t) =>
        t.refId === id
          ? {
              ...t,
              status: approve ? 'completed' : 'failed',
              usd: approve ? usdValue : t.usd,
              detail: !approve ? finalNote || 'Deposit rejected' : changed ? `${fmt(amount)} received and credited` : 'Credited to your wallet',
            }
          : t,
      ),
      notifications: [
        approve
          ? notify(
              dep.userId,
              'Deposit credited',
              `${fmt(amount)} has been added to your balance.${changed ? ` This is the amount that arrived, which differs from the ${fmt(dep.amount)} you entered.` : ''}`,
              'success',
            )
          : notify(dep.userId, 'Deposit rejected', finalNote || 'We could not confirm this deposit.', 'error'),
        ...s.notifications,
      ],
    };
    if (approve) next = patchUser(next, dep.userId, (u) => adjust(u, dep.asset, amount));
    return audit(next, approve ? 'Deposit approved' : 'Deposit rejected', `${fmt(amount)}${changed ? ` (user reported ${fmt(dep.amount)})` : ''} · ${dep.id}`);
  });
  return { ok: true, message: approve ? `Deposit approved and ${fmt(amount)} credited` : 'Deposit rejected' };
}

export async function reviewWithdrawal(id: string, approve: boolean, note?: string): Promise<Result> {
  if (REMOTE) return R.call('review_withdrawal', { p_id: id, p_approve: approve, p_note: note ?? null });
  await sleep(NETWORK_DELAY + 300);
  const w = getState().withdrawals.find((x) => x.id === id);
  if (!w || w.status !== 'pending') return fail('Withdrawal is no longer pending.');
  const payoutRef = approve ? simulatePayout(w.kind) : undefined;
  setState((s) => {
    let next: AppState = {
      ...s,
      withdrawals: s.withdrawals.map((x) => (x.id === id ? { ...x, status: approve ? 'approved' : 'rejected', reviewedAt: Date.now(), payoutRef, note } : x)),
      transactions: s.transactions.map((t) =>
        t.refId === id ? { ...t, status: approve ? 'completed' : 'failed', detail: approve ? 'Paid out' : `Refunded · ${note || 'Rejected'}` } : t,
      ),
      notifications: [
        approve
          ? notify(w.userId, 'Withdrawal paid', `${w.amount} ${assetLabel(w.asset)} is on its way.`, 'success')
          : notify(w.userId, 'Withdrawal rejected', `Funds were returned to your balance. ${note ?? ''}`.trim(), 'error'),
        ...s.notifications,
      ],
    };
    if (!approve) next = patchUser(next, w.userId, (u) => adjust(u, w.asset, w.amount)); // release hold
    return audit(next, approve ? 'Withdrawal approved' : 'Withdrawal rejected', `${w.amount} ${assetLabel(w.asset)} · ${w.id}`);
  });
  return { ok: true, message: approve ? 'Withdrawal approved and payout sent' : 'Withdrawal rejected and funds refunded' };
}

export async function setUserSuspended(userId: string, suspended: boolean, reason?: string): Promise<Result> {
  if (REMOTE) return R.call('set_user_suspended', { p_user: userId, p_suspended: suspended, p_reason: reason ?? null });
  const user = findUser(getState(), userId);
  if (!user) return fail('User not found.');
  if (suspended && !reason?.trim()) return fail('Add a reason for the suspension.');
  await sleep(NETWORK_DELAY);
  setState((s) =>
    audit(
      {
        ...patchUser(s, userId, (u) => ({ ...u, status: suspended ? 'suspended' : 'active', suspendReason: suspended ? reason?.trim() : undefined })),
        notifications: [
          suspended
            ? notify(userId, 'Account suspended', reason?.trim() || 'Contact support for details.', 'error')
            : notify(userId, 'Account restored', 'Your account is active again.', 'success'),
          ...s.notifications,
        ],
      },
      suspended ? 'User suspended' : 'User reinstated',
      user.email,
    ),
  );
  return { ok: true, message: suspended ? `${user.name} suspended` : `${user.name} reinstated` };
}

/** Manual credit, e.g. for an off-platform bank transfer the admin has confirmed. */
export async function creditUser(userId: string, asset: AssetId, amount: number, usdValue: number, note: string): Promise<Result> {
  if (REMOTE) return R.call('credit_user', { p_user: userId, p_asset: asset, p_amount: amount, p_usd_value: usdValue, p_note: note });
  const user = findUser(getState(), userId);
  if (!user) return fail('User not found.');
  if (!(amount > 0)) return fail('Enter an amount greater than zero.');
  if (!note.trim()) return fail('Add a reference note for the audit log.');
  await sleep(NETWORK_DELAY);
  const dep: Deposit = { id: uid('d_'), userId, method: 'admin', asset, amount, usdValue, reference: note.trim(), status: 'approved', createdAt: Date.now(), reviewedAt: Date.now() };
  setState((s) =>
    audit(
      {
        ...patchUser(s, userId, (u) => adjust(u, asset, amount)),
        deposits: [dep, ...s.deposits],
        transactions: [tx({ userId, type: 'admin_credit', title: 'Balance added', detail: note.trim(), usd: usdValue, status: 'completed', refId: dep.id }), ...s.transactions],
        notifications: [notify(userId, 'Balance added', `${amount} ${assetLabel(asset)} was credited to your account.`, 'success'), ...s.notifications],
      },
      'Manual credit',
      `${amount} ${assetLabel(asset)} → ${user.email}`,
    ),
  );
  return { ok: true, message: `Credited ${amount} ${assetLabel(asset)} to ${user.name}` };
}

export async function updateSettings(patch: Partial<Settings>): Promise<Result> {
  if (REMOTE) return R.call('update_settings', { p_patch: patch });
  await sleep(NETWORK_DELAY);
  const next = { ...getState().settings, ...patch };
  if (!(next.cardFee >= 0)) return fail('Card fee cannot be negative.');
  if (!(next.earnRatePct >= 0 && next.earnRatePct <= 100)) return fail('Interest must be between 0% and 100%.');
  if (!(next.earnPeriodDays >= 1 && next.earnPeriodDays <= 3650)) return fail('Duration must be between 1 and 3650 days.');
  if (!next.seasonLabel.trim()) return fail('Give the season a name.');
  if (!(next.signupBonusUsd >= 0 && next.signupBonusUsd <= 1000)) return fail('Sign-up bonus must be between $0 and $1,000.');
  if (!(next.referralRewardUsd >= 0 && next.referralRewardUsd <= 1000)) return fail('Referral reward must be between $0 and $1,000.');
  setState((s) => audit({ ...s, settings: next }, 'Settings updated', Object.keys(patch).join(', ')));
  return { ok: true, message: 'Settings saved' };
}

/** Send an in-app notification to every user, a chosen group, or one user. */
export async function sendBroadcast(input: { audience: BroadcastAudience; userIds: string[]; title: string; body: string; tone: AppNotification['tone'] }): Promise<Result> {
  const title = input.title.trim();
  const body = input.body.trim();
  if (!title) return fail('Add a title.');
  if (title.length > 80) return fail('Keep the title under 80 characters.');
  if (!body) return fail('Write a message.');
  if (body.length > 500) return fail('Keep the message under 500 characters.');
  if (REMOTE) return R.call('send_broadcast', { p_audience: input.audience, p_user_ids: input.userIds, p_title: title, p_body: body, p_tone: input.tone });
  const users = getState().users;
  const ids = input.audience === 'all' ? users.map((u) => u.id) : [...new Set(input.userIds)].filter((id) => users.some((u) => u.id === id));
  if (input.audience === 'individual' && ids.length !== 1) return fail('Choose a user.');
  if (!ids.length) return fail('Choose at least one user.');
  await sleep(NETWORK_DELAY);
  const b: Broadcast = { id: uid('b_'), audience: input.audience, userIds: ids, title, body, tone: input.tone, sentAt: Date.now() };
  setState((s) =>
    audit(
      {
        ...s,
        notifications: [...ids.map((id) => notify(id, title, body, input.tone)), ...s.notifications],
        broadcasts: [b, ...(s.broadcasts ?? [])].slice(0, 100),
      },
      'Notification sent',
      `"${title}" → ${input.audience === 'all' ? 'all users' : `${ids.length} user${ids.length === 1 ? '' : 's'}`}`,
    ),
  );
  const who = ids.length === 1 ? users.find((u) => u.id === ids[0])?.name ?? '1 user' : `${ids.length} users`;
  return { ok: true, message: `Notification sent to ${who}` };
}

/** Remove addresses saved by older versions (or written by someone else). They are already ignored. */
export async function clearSavedDepositAddresses(): Promise<Result> {
  if (REMOTE) return fail('There are no saved addresses to remove.'); // the backend never stores any
  await sleep(NETWORK_DELAY);
  const saved = getState().settings.depositAddresses;
  if (!saved || !Object.keys(saved).length) return fail('There are no saved addresses to remove.');
  setState((s) => {
    const { depositAddresses: _removed, ...settings } = s.settings;
    return audit({ ...s, settings }, 'Saved deposit addresses removed', Object.keys(saved).map((id) => coinMeta(id)?.symbol ?? id).join(', '));
  });
  return { ok: true, message: 'Saved addresses removed' };
}
