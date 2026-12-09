// Domain types for Chain Wallet. Every monetary `usd` value is stored in US dollars;
// crypto `amount` values are stored in coin units.

export type Currency = 'USD' | 'GBP' | 'EUR';

export type KycStatus = 'unverified' | 'pending' | 'verified' | 'rejected';
export type AccountStatus = 'active' | 'suspended';
export type ReviewStatus = 'pending' | 'approved' | 'rejected';
export type CardStatus = 'inactive' | 'pending' | 'active';
export type Gender = 'male' | 'female';

/** `usd` for the fiat cash balance, otherwise a CoinGecko coin id (e.g. "bitcoin"). */
export type AssetId = string;

export interface CardInfo {
  status: CardStatus;
  frozen: boolean;
  number: string; // 16 digits, mock-issued
  expiry: string; // MM/YY
  cvv: string;
  pendingSince?: number;
  feePaid?: number;
  activatedAt?: number;
  spendLimit: number;
  onlinePayments: boolean;
}

export interface UserPrefs {
  currency: Currency;
  twoFactor: boolean;
  notifications: {
    deposits: boolean;
    withdrawals: boolean;
    earn: boolean;
    marketing: boolean;
  };
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  /** 'portrait' (seeded demo photo) or an uploaded image as a data URL. Empty = character/initials. */
  avatar?: string;
  /** Picks the default male or female character avatar. */
  gender?: Gender;
  joinedAt: number;
  status: AccountStatus;
  suspendReason?: string;
  kyc: KycStatus;
  usd: number; // spendable fiat balance
  holdings: Record<string, number>; // coinId -> amount
  stocks: Record<string, number>; // ticker symbol -> shares
  card: CardInfo;
  prefs: UserPrefs;
  connectedWallet?: string;
  /** Code friends enter at sign-up. */
  referralCode: string;
  /** Id of the user whose code this user signed up with. */
  referredBy?: string;
  /** When the referrer was paid for this user (paid once, after this user is verified). */
  referralRewardedAt?: number;
}

export type DepositMethod = 'card' | 'crypto' | 'wallet' | 'admin';

export interface Deposit {
  id: string;
  userId: string;
  method: DepositMethod;
  asset: AssetId;
  amount: number; // coin units, or USD when asset === 'usd'
  usdValue: number; // estimate at request time
  reference?: string; // tx hash / checkout reference
  network?: string;
  status: ReviewStatus;
  createdAt: number;
  reviewedAt?: number;
  note?: string;
}

/** Receipt for an in-app transfer by email. Names and emails are as they were when it was sent. */
export interface Transfer {
  id: string;
  reference: string;
  senderId?: string;
  recipientId?: string;
  senderName: string;
  /** Masked (j•••@gmail.com) on the recipient's copy. */
  senderEmail: string;
  recipientName: string;
  recipientEmail: string;
  asset: AssetId;
  amount: number;
  usdValue: number;
  note?: string;
  createdAt: number;
}

export interface Withdrawal {
  id: string;
  userId: string;
  asset: AssetId;
  amount: number;
  usdValue: number;
  destination: string; // bank account label or wallet address
  network?: string;
  kind: 'bank' | 'crypto';
  status: ReviewStatus;
  createdAt: number;
  reviewedAt?: number;
  payoutRef?: string;
  note?: string;
}

export type DocType = 'passport' | 'national_id' | 'drivers_license';

export interface KycRequest {
  id: string;
  userId: string;
  fullName: string;
  dob: string;
  country: string;
  address: string;
  docType: DocType;
  docNumber: string;
  docFileName: string;
  selfieFileName?: string;
  /** Storage paths of the uploaded files. Admin only; cleared once the files are deleted. */
  docPath?: string;
  selfiePath?: string;
  /** When the files were deleted (5 days after review). */
  filesDeletedAt?: number;
  status: ReviewStatus;
  createdAt: number;
  reviewedAt?: number;
  note?: string;
}

export interface Investment {
  id: string;
  userId: string;
  principal: number;
  ratePct: number; // locked at time of investing
  periodDays: number; // locked at time of investing
  season: string;
  startedAt: number;
  status: 'active' | 'closed';
  closedAt?: number;
  payout?: number;
}

export type TxType =
  | 'deposit'
  | 'withdrawal'
  | 'send'
  | 'transfer_out'
  | 'transfer_in'
  | 'swap'
  | 'invest'
  | 'redeem'
  | 'card_fee'
  | 'admin_credit'
  | 'bonus'
  | 'referral';

export interface Transaction {
  id: string;
  userId: string;
  type: TxType;
  title: string;
  detail: string;
  usd: number; // signed effect on portfolio value (estimate)
  status: 'pending' | 'completed' | 'failed';
  createdAt: number;
  refId?: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  body: string;
  createdAt: number;
  read: boolean;
  tone: 'info' | 'success' | 'warning' | 'error';
}

export interface Settings {
  cardFee: number;
  cardPromoFree: boolean;
  earnRatePct: number;
  earnPeriodDays: number;
  seasonLabel: string;
  minWithdrawalUsd: number;
  swapFeePct: number;
  /** Free balance credited to every new account. */
  signupBonusUsd: number;
  /** Paid to the referrer once their friend's identity is verified. */
  referralRewardUsd: number;
  /** Admin overrides for deposit addresses, keyed by coin id. Missing = use the .env default. */
  depositAddresses?: Record<string, string>;
}

export interface Session {
  userId: string | null;
  adminUnlocked: boolean;
  /** Backend mode: true until the saved sign-in has been checked and the first data load is done. */
  booting?: boolean;
  /** Backend mode: the signed-in account is flagged as an admin (the console still needs the passcode). */
  isAdmin?: boolean;
}

export interface AuditEntry {
  id: string;
  at: number;
  action: string;
  target: string;
}

export type BroadcastAudience = 'all' | 'selected' | 'individual';

/** A notification an admin sent to one or more users. */
export interface Broadcast {
  id: string;
  audience: BroadcastAudience;
  userIds: string[];
  title: string;
  body: string;
  tone: AppNotification['tone'];
  sentAt: number;
}

export interface AppState {
  version: number;
  session: Session;
  users: User[];
  deposits: Deposit[];
  withdrawals: Withdrawal[];
  kyc: KycRequest[];
  investments: Investment[];
  transactions: Transaction[];
  notifications: AppNotification[];
  settings: Settings;
  audit: AuditEntry[];
  /** Admin-sent notifications (optional so older saved data still loads). */
  broadcasts?: Broadcast[];
  /** Receipts for transfers by email (optional so older saved data still loads). */
  transfers?: Transfer[];
}

export interface CoinMarket {
  id: string;
  symbol: string;
  name: string;
  image?: string;
  price: number;
  change24h: number | null;
  marketCap?: number;
  volume24h?: number;
}

export type Result<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };
