import type { AppState, CardInfo, User, UserPrefs } from '../types';

const DAY = 86_400_000;
export const CURRENT_USER_ID = 'u_ezekiel';

export function issueCard(): CardInfo {
  const digits = () => Math.floor(Math.random() * 10);
  const body = Array.from({ length: 11 }, digits).join('');
  const exp = new Date();
  return {
    status: 'inactive',
    frozen: false,
    number: `41${body}878`.slice(0, 12) + '5878',
    expiry: `${String(exp.getMonth() + 1).padStart(2, '0')}/${String((exp.getFullYear() + 3) % 100).padStart(2, '0')}`,
    cvv: String(100 + Math.floor(Math.random() * 900)),
    spendLimit: 2000,
    onlinePayments: true,
  };
}

const prefs = (): UserPrefs => ({
  currency: 'USD',
  twoFactor: false,
  notifications: { deposits: true, withdrawals: true, earn: true, marketing: false },
});

/** Short shareable code, e.g. "AMAKA7Q2". */
export function makeReferralCode(name: string, taken: string[] = []): string {
  const base = name.replace(/[^a-z]/gi, '').toUpperCase().slice(0, 6) || 'CHAIN';
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    const code = base + Array.from({ length: 3 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
    if (!taken.includes(code)) return code;
  }
}

/** A fresh account record with defaults (used by the seed and by registration). */
export function newUserRecord(partial: Partial<User> & Pick<User, 'id' | 'name' | 'email'>): User {
  return user({ joinedAt: Date.now(), ...partial });
}

function user(partial: Partial<User> & Pick<User, 'id' | 'name' | 'email'>): User {
  return {
    referralCode: makeReferralCode(partial.name),
    joinedAt: Date.now() - 120 * DAY,
    status: 'active',
    kyc: 'unverified',
    usd: 0,
    holdings: {},
    stocks: {},
    card: issueCard(),
    prefs: prefs(),
    ...partial,
  };
}

export function createSeed(): AppState {
  const now = Date.now();
  return {
    version: 4,
    session: { userId: null, adminUnlocked: false },
    users: [
      user({
        id: CURRENT_USER_ID,
        name: 'Ezekiel',
        email: 'ezekiel@example.com',
        avatar: 'portrait',
        gender: 'male',
        usd: 23000,
        holdings: { bitcoin: 0.055, ethereum: 0.85, solana: 0.4, binancecoin: 1 },
        stocks: { AAPL: 4, NVDA: 6, TSLA: 2 },
        card: { ...issueCard(), expiry: '05/29' },
        referralCode: 'EZEKIEL10',
      }),
      user({ id: 'u_amaka', name: 'Amaka Obi', email: 'amaka@example.com', gender: 'female', kyc: 'pending', referredBy: CURRENT_USER_ID, referralCode: 'AMAKA4KD', usd: 1250, holdings: { ethereum: 0.3 } }),
      user({ id: 'u_tunde', name: 'Tunde Bello', email: 'tunde@example.com', gender: 'male', kyc: 'verified', usd: 4800, holdings: { bitcoin: 0.02, tether: 500 }, stocks: { MSFT: 1.5 }, referralCode: 'TUNDE7XP' }),
      user({ id: 'u_lina', name: 'Lina Park', email: 'lina@example.com', gender: 'female', kyc: 'verified', usd: 310, holdings: { solana: 12 }, referralCode: 'LINA9RT' }),
      user({ id: 'u_marco', name: 'Marco Rossi', email: 'marco@example.com', gender: 'male', status: 'suspended', suspendReason: 'Chargeback fraud investigation', usd: 90, referralCode: 'MARCO2WQ' }),
    ],
    deposits: [
      { id: 'd_seed1', userId: 'u_amaka', method: 'card', asset: 'usd', amount: 300, usdValue: 300, reference: 'CHK-7Q2LMA', status: 'pending', createdAt: now - 2 * 3600_000 },
      { id: 'd_seed2', userId: 'u_lina', method: 'crypto', asset: 'solana', amount: 3, usdValue: 465, network: 'Solana', reference: '5hX9…demo', status: 'pending', createdAt: now - 26 * 3600_000 },
      { id: 'd_seed3', userId: 'u_tunde', method: 'wallet', asset: 'ethereum', amount: 0.15, usdValue: 532, network: 'Ethereum', reference: '0x8f3c…demo', status: 'approved', createdAt: now - 5 * DAY, reviewedAt: now - 5 * DAY + 3600_000 },
    ],
    withdrawals: [
      { id: 'w_seed1', userId: 'u_tunde', asset: 'usd', amount: 700, usdValue: 700, destination: 'GTBank •••• 4410 (Tunde Bello)', kind: 'bank', status: 'pending', createdAt: now - 5 * 3600_000 },
      { id: 'w_seed2', userId: 'u_lina', asset: 'solana', amount: 2, usdValue: 310, destination: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM', network: 'Solana', kind: 'crypto', status: 'pending', createdAt: now - 30 * 60_000 },
    ],
    kyc: [
      { id: 'k_seed1', userId: 'u_amaka', fullName: 'Amaka Chioma Obi', dob: '1994-03-11', country: 'Nigeria', address: '12 Admiralty Way, Lekki, Lagos', docType: 'national_id', docNumber: 'NIN-48201937', docFileName: 'amaka-nin-front.jpg', selfieFileName: 'amaka-selfie.jpg', status: 'pending', createdAt: now - 8 * 3600_000 },
    ],
    investments: [
      { id: 'i_seed1', userId: 'u_tunde', principal: 2000, ratePct: 1, periodDays: 90, season: 'Harmattan season', startedAt: now - 40 * DAY, status: 'active' },
    ],
    transactions: [
      { id: 't_seed1', userId: CURRENT_USER_ID, type: 'deposit', title: 'Deposit · Bank card', detail: 'Approved by Chain Wallet', usd: 5000, status: 'completed', createdAt: now - 12 * DAY },
      { id: 't_seed2', userId: CURRENT_USER_ID, type: 'swap', title: 'Swap USD → ETH', detail: '0.85 ETH', usd: 0, status: 'completed', createdAt: now - 9 * DAY },
    ],
    notifications: [
      { id: 'n_seed1', userId: CURRENT_USER_ID, title: 'Welcome to Chain Wallet', body: 'Verify your identity to unlock withdrawals and your crypto card.', createdAt: now - 3600_000, read: false, tone: 'info' },
    ],
    settings: {
      cardFee: 1,
      cardPromoFree: false,
      earnRatePct: 1,
      earnPeriodDays: 90,
      seasonLabel: 'Harmattan season',
      minWithdrawalUsd: 10,
      swapFeePct: 0.3,
      signupBonusUsd: 10,
      referralRewardUsd: 5,
    },
    audit: [],
  };
}
