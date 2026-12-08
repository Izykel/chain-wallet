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

const COINGECKO_PRO = String(import.meta.env.VITE_COINGECKO_PRO) === 'true';

export const ENDPOINTS = {
  coingecko: COINGECKO_PRO ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3',
  coinbaseWs: 'wss://ws-feed.exchange.coinbase.com',
  finnhub: 'https://finnhub.io/api/v1',
  stockLogo: 'https://financialmodelingprep.com/image-stock',
  metamaskDownload: 'https://metamask.io/download/',
} as const;
