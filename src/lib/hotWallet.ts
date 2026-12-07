/**
 * Hot-wallet configuration and payout simulation.
 * In production these calls belong on a server that holds signing keys; the browser
 * only ever sees public deposit addresses.
 */
import { coinMeta } from './coins';
import { uid } from './format';

const env = import.meta.env;

/** Built-in demo placeholders, used only when .env leaves an address empty. Nobody controls these. */
const PLACEHOLDER = {
  BTC: 'bc1qchainwalletdemo0hotwallet7x3k9p2m5q8r',
  EVM: '0x9C3b7f2A1d4E5f6071829304AbCdEf1234567890',
  SOL: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
};
const EVM = env.VITE_HOT_WALLET_EVM || PLACEHOLDER.EVM;

/**
 * Deposit addresses, fixed at build time from .env. They can't be changed from the app:
 * the admin panel only monitors them, so a hijacked admin session can't redirect deposits.
 */
export const DEFAULT_DEPOSIT_ADDRESSES: Record<string, string> = {
  bitcoin: env.VITE_HOT_WALLET_BTC || PLACEHOLDER.BTC,
  ethereum: EVM,
  binancecoin: EVM,
  tether: EVM,
  'usd-coin': EVM,
  solana: env.VITE_HOT_WALLET_SOL || PLACEHOLDER.SOL,
};

/** True when the address is a built-in demo placeholder (the .env value is missing). */
export function isPlaceholderAddress(address: string): boolean {
  return Object.values(PLACEHOLDER).includes(address);
}

/** The address users should send `coinId` to. Always the .env value; saved settings are ignored. */
export function depositAddress(coinId: string): string {
  return DEFAULT_DEPOSIT_ADDRESSES[coinId] || '';
}

/** Basic address sanity check per network family (format only — not a checksum validation). */
export function isPlausibleAddress(coinId: string, address: string): boolean {
  const a = address.trim();
  const meta = coinMeta(coinId);
  if (!meta) return false;
  switch (meta.addressKey) {
    case 'BTC':
      return /^(bc1[a-z0-9]{20,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/.test(a);
    case 'EVM':
      return /^0x[a-fA-F0-9]{40}$/.test(a);
    case 'SOL':
      return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a);
    case 'TRON':
      return /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a);
    case 'XRP':
      return /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(a);
    case 'ADA':
      return /^addr1[0-9a-z]{20,}$/.test(a);
    case 'DOGE':
      return /^D[1-9A-HJ-NP-Za-km-z]{25,34}$/.test(a);
  }
}

/** Simulates broadcasting a payout from the hot wallet; returns a mock reference. */
export function simulatePayout(kind: 'bank' | 'crypto'): string {
  return kind === 'bank' ? `PAYOUT-${uid().toUpperCase()}` : `0x${uid()}${uid()}${uid()}`.slice(0, 66);
}
