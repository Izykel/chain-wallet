/**
 * Stock quotes. With VITE_FINNHUB_API_KEY set, prices and logos come live from Finnhub
 * (free key at finnhub.io). Without a key the app shows fixed demo reference prices.
 */
import { ENDPOINTS } from './config';

export interface StockMeta {
  symbol: string;
  name: string;
  /** Demo reference price used when no API key is configured or the API fails. */
  fallbackPrice: number;
}

export interface StockQuote {
  symbol: string;
  name: string;
  price: number;
  change24h: number | null;
  logo?: string;
}

export const SUPPORTED_STOCKS: StockMeta[] = [
  { symbol: 'AAPL', name: 'Apple', fallbackPrice: 230 },
  { symbol: 'MSFT', name: 'Microsoft', fallbackPrice: 450 },
  { symbol: 'NVDA', name: 'NVIDIA', fallbackPrice: 180 },
  { symbol: 'TSLA', name: 'Tesla', fallbackPrice: 350 },
  { symbol: 'AMZN', name: 'Amazon', fallbackPrice: 220 },
  { symbol: 'GOOGL', name: 'Alphabet', fallbackPrice: 250 },
  { symbol: 'META', name: 'Meta Platforms', fallbackPrice: 700 },
];

export const stockMeta = (symbol: string) => SUPPORTED_STOCKS.find((s) => s.symbol === symbol);

const KEY = import.meta.env.VITE_FINNHUB_API_KEY?.trim();
export const hasStockApi = !!KEY;

/** Keyless company logo (Financial Modeling Prep's public image endpoint), used until/unless Finnhub returns one. */
export const publicLogo = (symbol: string) => `${ENDPOINTS.stockLogo}/${encodeURIComponent(symbol)}.png`;

export function fallbackQuotes(): Record<string, StockQuote> {
  return Object.fromEntries(SUPPORTED_STOCKS.map((s) => [s.symbol, { symbol: s.symbol, name: s.name, price: s.fallbackPrice, change24h: null, logo: publicLogo(s.symbol) }]));
}

async function finnhub<T>(path: string, symbol: string): Promise<T> {
  const res = await fetch(`${ENDPOINTS.finnhub}/${path}?symbol=${encodeURIComponent(symbol)}&token=${KEY}`);
  if (!res.ok) throw new Error(`Finnhub ${res.status}`);
  return (await res.json()) as T;
}

/** Latest quote per symbol (`c` = current price, `dp` = % change since previous close). */
export async function fetchQuotes(symbols: string[]): Promise<StockQuote[]> {
  if (!KEY) return [];
  const out = await Promise.all(
    symbols.map(async (symbol) => {
      const q = await finnhub<{ c: number; dp: number | null }>('quote', symbol);
      const meta = stockMeta(symbol);
      if (!(q.c > 0)) throw new Error(`No quote for ${symbol}`);
      return { symbol, name: meta?.name ?? symbol, price: q.c, change24h: q.dp ?? null, logo: publicLogo(symbol) } satisfies StockQuote;
    }),
  );
  return out;
}

/** Company logos (cached by the caller; they rarely change). */
export async function fetchLogos(symbols: string[]): Promise<Record<string, string>> {
  if (!KEY) return {};
  const entries = await Promise.all(
    symbols.map(async (s) => {
      try {
        const p = await finnhub<{ logo?: string }>('stock/profile2', s);
        return [s, p.logo ?? ''] as const;
      } catch {
        return [s, ''] as const;
      }
    }),
  );
  return Object.fromEntries(entries.filter(([, logo]) => logo));
}
