/**
 * Fixed limits and third-party endpoints, in one place.
 *
 * Fees, interest, minimum withdrawal and bonuses are NOT here: they live in the `settings` table
 * (editable in Admin → Settings) and reach the app through get_state(). The limits below are also
 * enforced by the database functions in supabase/migrations, so change both together.
 */
export const LIMITS = {
  cardDepositMinUsd: 5,
  cardDepositMaxUsd: 10_000,
  /** Shown at checkout; charged by the card processor, not by Chain Wallet. */
  cardProcessingFeePct: 1.5,
  spendLimitMinUsd: 50,
  spendLimitMaxUsd: 50_000,
} as const;

/**
 * Sends and withdrawals worth more than this (in USD) need a verified identity; smaller ones don't.
 * Also enforced by private.kyc_threshold_usd() in the database.
 */
export const KYC_THRESHOLD_USD = 4999;
export const needsVerification = (kyc: string, usd: number) => kyc !== 'verified' && usd > KYC_THRESHOLD_USD;

/** Display currencies users can pick. USD is the default. */
export const DISPLAY_CURRENCIES = [
  { code: 'USD', name: 'US Dollar' },
  { code: 'GBP', name: 'British Pound' },
  { code: 'EUR', name: 'Euro' },
] as const;

/** Where users go for help, including password recovery. */
export const SUPPORT_EMAIL = 'support@chainwallet.app';
export const supportMailto = (subject: string) => `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}`;

/** Block explorer page for a deposit's transaction, so the admin can see what actually arrived. */
const EXPLORERS: [RegExp, string][] = [
  [/^bitcoin/i, 'https://mempool.space/tx/'],
  [/^ethereum/i, 'https://etherscan.io/tx/'],
  [/^bnb|^bsc/i, 'https://bscscan.com/tx/'],
  [/^solana/i, 'https://solscan.io/tx/'],
];
export function explorerTxUrl(network: string | undefined, hash: string | undefined): string | undefined {
  if (!network || !hash || !/^(0x)?[A-Za-z0-9]{32,128}$/.test(hash)) return undefined;
  const base = EXPLORERS.find(([re]) => re.test(network))?.[1];
  return base ? base + encodeURIComponent(hash) : undefined;
}

const COINGECKO_PRO = String(import.meta.env.VITE_COINGECKO_PRO) === 'true';

export const ENDPOINTS = {
  coingecko: COINGECKO_PRO ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3',
  coinbaseWs: 'wss://ws-feed.exchange.coinbase.com',
  finnhub: 'https://finnhub.io/api/v1',
  stockLogo: 'https://financialmodelingprep.com/image-stock',
  metamaskDownload: 'https://metamask.io/download/',
} as const;

/**
 * Full URL of the app root, e.g. https://chainwallet.online/ or https://izykel.github.io/chain-wallet/.
 * Use it for links that leave the app (email redirects, referral links), so they work under a sub-path.
 */
export function appUrl(path = ''): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`;
}
