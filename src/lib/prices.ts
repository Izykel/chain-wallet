/**
 * Market data layer.
 *  - CoinGecko REST: coin icons, 24h change, market list, FX rates (polled).
 *  - Coinbase Exchange WebSocket: tick-by-tick prices for supported pairs (no key).
 * Both degrade gracefully: if the network fails the UI keeps the last known (or fallback) prices.
 */
import type { CoinMarket, Currency } from '../types';
import { SUPPORTED_COINS } from './coins';

const KEY = import.meta.env.VITE_COINGECKO_API_KEY as string | undefined;
const PRO = String(import.meta.env.VITE_COINGECKO_PRO) === 'true';
const BASE = PRO ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3';

function cgHeaders(): HeadersInit {
  if (!KEY) return { accept: 'application/json' };
  return PRO ? { accept: 'application/json', 'x-cg-pro-api-key': KEY } : { accept: 'application/json', 'x-cg-demo-api-key': KEY };
}

interface CgMarket {
  id: string;
  symbol: string;
  name: string;
  image: string;
  current_price: number;
  price_change_percentage_24h: number | null;
  market_cap: number;
  total_volume: number;
}

function mapMarket(m: CgMarket): CoinMarket {
  return {
    id: m.id,
    symbol: m.symbol.toUpperCase(),
    name: m.name,
    image: m.image,
    price: m.current_price,
    change24h: m.price_change_percentage_24h,
    marketCap: m.market_cap,
    volume24h: m.total_volume,
  };
}

export async function fetchMarkets(opts: { ids?: string[]; perPage?: number; signal?: AbortSignal } = {}): Promise<CoinMarket[]> {
  const params = new URLSearchParams({
    vs_currency: 'usd',
    order: 'market_cap_desc',
    per_page: String(opts.perPage ?? 50),
    page: '1',
    sparkline: 'false',
    price_change_percentage: '24h',
  });
  if (opts.ids?.length) params.set('ids', opts.ids.join(','));
  const res = await fetch(`${BASE}/coins/markets?${params}`, { headers: cgHeaders(), signal: opts.signal });
  if (!res.ok) throw new Error(`CoinGecko ${res.status}`);
  const data = (await res.json()) as CgMarket[];
  return data.map(mapMarket);
}

export function fetchSupportedMarkets(signal?: AbortSignal) {
  return fetchMarkets({ ids: SUPPORTED_COINS.map((c) => c.id), perPage: SUPPORTED_COINS.length, signal });
}

export const FALLBACK_FX: Record<Currency, number> = { USD: 1, EUR: 0.92, GBP: 0.79, NGN: 1550 };

/** Units of each currency per 1 USD, derived from CoinGecko's BTC-based exchange rates. */
export async function fetchFx(signal?: AbortSignal): Promise<Record<Currency, number>> {
  const res = await fetch(`${BASE}/exchange_rates`, { headers: cgHeaders(), signal });
  if (!res.ok) throw new Error(`CoinGecko ${res.status}`);
  const { rates } = (await res.json()) as { rates: Record<string, { value: number }> };
  const usd = rates.usd?.value;
  if (!usd) throw new Error('Missing USD rate');
  const pick = (k: string, fb: number) => (rates[k]?.value ? rates[k].value / usd : fb);
  return { USD: 1, EUR: pick('eur', FALLBACK_FX.EUR), GBP: pick('gbp', FALLBACK_FX.GBP), NGN: pick('ngn', FALLBACK_FX.NGN) };
}

/**
 * Subscribe to Coinbase Exchange ticker channel. Returns an unsubscribe function.
 * Reconnects with backoff when the socket drops.
 */
export function subscribeCoinbaseTicker(
  productToCoin: Record<string, string>,
  onTick: (coinId: string, price: number) => void,
): () => void {
  if (String(import.meta.env.VITE_ENABLE_COINBASE_WS) === 'false' || typeof WebSocket === 'undefined') return () => {};
  const products = Object.keys(productToCoin);
  let ws: WebSocket | null = null;
  let closed = false;
  let retry = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const connect = () => {
    ws = new WebSocket('wss://ws-feed.exchange.coinbase.com');
    ws.onopen = () => {
      retry = 0;
      ws?.send(JSON.stringify({ type: 'subscribe', product_ids: products, channels: ['ticker'] }));
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data as string) as { type?: string; product_id?: string; price?: string };
        if (msg.type === 'ticker' && msg.product_id && msg.price) {
          const coin = productToCoin[msg.product_id];
          const price = Number(msg.price);
          if (coin && Number.isFinite(price)) onTick(coin, price);
        }
      } catch {
        /* ignore malformed frames */
      }
    };
    ws.onclose = () => {
      if (closed) return;
      retry = Math.min(retry + 1, 6);
      timer = setTimeout(connect, 1000 * 2 ** retry);
    };
    ws.onerror = () => ws?.close();
  };
  connect();
  return () => {
    closed = true;
    if (timer) clearTimeout(timer);
    ws?.close();
  };
}
