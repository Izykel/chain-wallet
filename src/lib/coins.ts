import type { CoinMarket } from '../types';

export interface CoinMeta {
  id: string; // CoinGecko id
  symbol: string;
  name: string;
  glyph: string; // shown while the live icon loads / if it fails
  network: string;
  addressKey: 'BTC' | 'EVM' | 'SOL' | 'TRON' | 'XRP' | 'ADA' | 'DOGE';
  coinbase?: string; // Coinbase Exchange product id for live ticks
  fallbackPrice: number;
}

/** Assets the wallet can hold. Order = display priority. */
export const SUPPORTED_COINS: CoinMeta[] = [
  { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', glyph: '₿', network: 'Bitcoin', addressKey: 'BTC', coinbase: 'BTC-USD', fallbackPrice: 93000 },
  { id: 'ethereum', symbol: 'ETH', name: 'Ethereum', glyph: 'Ξ', network: 'Ethereum (ERC-20)', addressKey: 'EVM', coinbase: 'ETH-USD', fallbackPrice: 3550 },
  { id: 'solana', symbol: 'SOL', name: 'Solana', glyph: '◎', network: 'Solana', addressKey: 'SOL', coinbase: 'SOL-USD', fallbackPrice: 155 },
  { id: 'binancecoin', symbol: 'BNB', name: 'BNB', glyph: '◇', network: 'BNB Smart Chain (BEP-20)', addressKey: 'EVM', fallbackPrice: 602 },
  { id: 'tether', symbol: 'USDT', name: 'Tether', glyph: '₮', network: 'Ethereum (ERC-20)', addressKey: 'EVM', coinbase: 'USDT-USD', fallbackPrice: 1 },
  { id: 'usd-coin', symbol: 'USDC', name: 'USD Coin', glyph: '$', network: 'Ethereum (ERC-20)', addressKey: 'EVM', fallbackPrice: 1 },
  { id: 'ripple', symbol: 'XRP', name: 'XRP', glyph: '✕', network: 'XRP Ledger', addressKey: 'XRP', coinbase: 'XRP-USD', fallbackPrice: 2.1 },
  { id: 'cardano', symbol: 'ADA', name: 'Cardano', glyph: '₳', network: 'Cardano', addressKey: 'ADA', coinbase: 'ADA-USD', fallbackPrice: 0.75 },
  { id: 'dogecoin', symbol: 'DOGE', name: 'Dogecoin', glyph: 'Ð', network: 'Dogecoin', addressKey: 'DOGE', coinbase: 'DOGE-USD', fallbackPrice: 0.32 },
  { id: 'tron', symbol: 'TRX', name: 'TRON', glyph: 'T', network: 'TRON (TRC-20)', addressKey: 'TRON', fallbackPrice: 0.25 },
  { id: 'avalanche-2', symbol: 'AVAX', name: 'Avalanche', glyph: 'A', network: 'Avalanche C-Chain', addressKey: 'EVM', coinbase: 'AVAX-USD', fallbackPrice: 38 },
];

/** Coins users can deposit/receive. The admin sets one deposit address for each (Admin → Settings). */
export const DEPOSIT_COIN_IDS = ['bitcoin', 'ethereum', 'solana', 'binancecoin', 'tether', 'usd-coin'] as const;
export const DEPOSIT_COINS: CoinMeta[] = SUPPORTED_COINS.filter((c) => (DEPOSIT_COIN_IDS as readonly string[]).includes(c.id));
export const isDepositCoin = (id: string) => (DEPOSIT_COIN_IDS as readonly string[]).includes(id);

export const COIN_BY_ID: Record<string, CoinMeta> = Object.fromEntries(SUPPORTED_COINS.map((c) => [c.id, c]));

export function coinMeta(id: string): CoinMeta | undefined {
  return COIN_BY_ID[id];
}

export function fallbackMarkets(): Record<string, CoinMarket> {
  return Object.fromEntries(
    SUPPORTED_COINS.map((c) => [
      c.id,
      { id: c.id, symbol: c.symbol, name: c.name, price: c.fallbackPrice, change24h: null } satisfies CoinMarket,
    ]),
  );
}
