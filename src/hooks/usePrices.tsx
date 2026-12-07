import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { SUPPORTED_COINS, fallbackMarkets } from '../lib/coins';
import { FALLBACK_FX, fetchFx, fetchSupportedMarkets, subscribeCoinbaseTicker } from '../lib/prices';
import type { CoinMarket, Currency } from '../types';

type FeedStatus = 'loading' | 'live' | 'delayed' | 'offline';

interface PricesValue {
  markets: Record<string, CoinMarket>;
  prices: Record<string, number>;
  fx: Record<Currency, number>;
  status: FeedStatus;
  lastUpdated: number | null;
  refresh: () => Promise<void>;
}

const PricesContext = createContext<PricesValue | null>(null);
const POLL_MS = 60_000;
const CACHE_KEY = 'chain-wallet:markets:v2';
const FX_KEY = 'chain-wallet:fx';
const FX_TTL = 3_600_000;

interface Cached<T> {
  at: number;
  data: T;
}

function readCache<T>(key: string): Cached<T> | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Cached<T>) : null;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, data: T) {
  try {
    localStorage.setItem(key, JSON.stringify({ at: Date.now(), data }));
  } catch {
    /* ignore */
  }
}

export function PricesProvider({ children }: { children: ReactNode }) {
  const [cached] = useState(() => readCache<Record<string, CoinMarket>>(CACHE_KEY));
  const [fresh] = useState(() => !!cached && Date.now() - cached.at < POLL_MS);
  const [markets, setMarkets] = useState<Record<string, CoinMarket>>(() => ({ ...fallbackMarkets(), ...(cached?.data ?? {}) }));
  const [fx, setFx] = useState(() => readCache<Record<Currency, number>>(FX_KEY)?.data ?? FALLBACK_FX);
  const [status, setStatus] = useState<FeedStatus>(fresh ? 'live' : 'loading');
  const [lastUpdated, setLastUpdated] = useState<number | null>(cached?.at ?? null);
  const hadData = useRef(!!cached);
  const failures = useRef(0);

  const refresh = async () => {
    try {
      const list = await fetchSupportedMarkets();
      setMarkets((prev) => {
        const next = { ...prev };
        for (const m of list) next[m.id] = m;
        writeCache(CACHE_KEY, next);
        return next;
      });
      hadData.current = true;
      failures.current = 0;
      setStatus('live');
      setLastUpdated(Date.now());
    } catch {
      // Free CoinGecko tier rate-limits (HTTP 429, surfaced by browsers as a CORS error).
      failures.current += 1;
      setStatus(hadData.current ? 'delayed' : 'offline');
    }
  };

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let cancelled = false;
    // Poll with exponential backoff on failures; skip the first fetch if the cache is fresh.
    const loop = async (first: boolean) => {
      if (!(first && fresh)) await refresh();
      if (cancelled) return;
      const backoff = Math.min(POLL_MS * 2 ** failures.current, 10 * POLL_MS);
      const wait = first && fresh && cached ? Math.max(5_000, POLL_MS - (Date.now() - cached.at)) : backoff;
      timer = setTimeout(() => loop(false), wait);
    };
    loop(true);

    const fxCached = readCache<Record<Currency, number>>(FX_KEY);
    if (!fxCached || Date.now() - fxCached.at > FX_TTL) {
      fetchFx()
        .then((r) => {
          setFx(r);
          writeCache(FX_KEY, r);
        })
        .catch(() => {});
    }

    const productToCoin = Object.fromEntries(SUPPORTED_COINS.filter((c) => c.coinbase).map((c) => [c.coinbase!, c.id]));
    // Throttle ticks into one state update per second.
    const pending: Record<string, number> = {};
    const flush = setInterval(() => {
      // Take the batch out *before* updating state: React may run the updater twice
      // (StrictMode), so it must not consume `pending` itself.
      const batch = { ...pending };
      for (const k of Object.keys(batch)) delete pending[k];
      if (!Object.keys(batch).length) return;
      setMarkets((prev) => {
        const next = { ...prev };
        for (const [k, price] of Object.entries(batch)) {
          if (next[k] && Number.isFinite(price)) next[k] = { ...next[k], price };
        }
        return next;
      });
      setStatus('live');
      setLastUpdated(Date.now());
    }, 1000);
    const unsub = subscribeCoinbaseTicker(productToCoin, (coin, price) => {
      pending[coin] = price;
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearInterval(flush);
      unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = useMemo<PricesValue>(() => {
    const prices = Object.fromEntries(Object.values(markets).map((m) => [m.id, m.price]));
    return { markets, prices, fx, status, lastUpdated, refresh };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markets, fx, status, lastUpdated]);

  return <PricesContext.Provider value={value}>{children}</PricesContext.Provider>;
}

export function usePrices(): PricesValue {
  const ctx = useContext(PricesContext);
  if (!ctx) throw new Error('usePrices must be used inside PricesProvider');
  return ctx;
}
