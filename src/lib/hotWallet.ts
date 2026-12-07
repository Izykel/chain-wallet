/**
 * Hot-wallet configuration and payout simulation.
 * In production these calls belong on a server that holds signing keys; the browser
 * only ever sees public deposit addresses.
 */
import { coinMeta } from './coins';
import { uid } from './format';

const env = import.meta.env;
const EVM_DEFAULT = env.VITE_HOT_WALLET_EVM || '0x9C3b7f2A1d4E5f6071829304AbCdEf1234567890';

/** Starting deposit addresses from .env. The admin can replace each one in Admin → Settings. */
export const DEFAULT_DEPOSIT_ADDRESSES: Record<string, string> = {
  bitcoin: env.VITE_HOT_WALLET_BTC || 'bc1qchainwalletdemo0hotwallet7x3k9p2m5q8r',
  ethereum: EVM_DEFAULT,
  binancecoin: EVM_DEFAULT,
  tether: EVM_DEFAULT,
  'usd-coin': EVM_DEFAULT,
  solana: env.VITE_HOT_WALLET_SOL || '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
};

/**
 * The address users should send `coinId` to. Pass the live settings overrides
 * (`useAppState().settings.depositAddresses`) so screens update when the admin changes one.
 */
export function depositAddress(coinId: string, overrides?: Record<string, string>): string {
  return overrides?.[coinId]?.trim() || DEFAULT_DEPOSIT_ADDRESSES[coinId] || '';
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
