import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { SUPPORTED_STOCKS, fallbackQuotes, fetchLogos, fetchQuotes, hasStockApi, type StockQuote } from '../lib/stocks';

type StockStatus = 'demo' | 'loading' | 'live' | 'delayed';

interface StocksValue {
  quotes: Record<string, StockQuote>;
  status: StockStatus;
  lastUpdated: number | null;
}

const StocksContext = createContext<StocksValue | null>(null);
const POLL_MS = 60_000;
const CACHE_KEY = 'chain-wallet:stocks:v1';
const LOGO_KEY = 'chain-wallet:stock-logos:v1';

function read<T>(key: string): { at: number; data: T } | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function write<T>(key: string, data: T) {
  try {
    localStorage.setItem(key, JSON.stringify({ at: Date.now(), data }));
  } catch {
    /* ignore */
  }
}

export function StocksProvider({ children }: { children: ReactNode }) {
  const [quotes, setQuotes] = useState<Record<string, StockQuote>>(() => {
    const base = fallbackQuotes();
    if (!hasStockApi) return base;
    const cached = read<Record<string, StockQuote>>(CACHE_KEY)?.data ?? {};
    const logos = read<Record<string, string>>(LOGO_KEY)?.data ?? {};
    const merged = { ...base, ...cached };
    for (const s of Object.keys(merged)) if (logos[s]) merged[s] = { ...merged[s], logo: logos[s] };
    return merged;
  });
  const [status, setStatus] = useState<StockStatus>(hasStockApi ? 'loading' : 'demo');
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);

  useEffect(() => {
    if (!hasStockApi) return;
    let alive = true;
    const symbols = SUPPORTED_STOCKS.map((s) => s.symbol);

    const load = async () => {
      try {
        const list = await fetchQuotes(symbols);
        if (!alive) return;
        setQuotes((prev) => {
          const next = { ...prev };
          for (const q of list) next[q.symbol] = { ...q, logo: prev[q.symbol]?.logo ?? q.logo };
          write(CACHE_KEY, Object.fromEntries(list.map((q) => [q.symbol, q])));
          return next;
        });
        setStatus('live');
        setLastUpdated(Date.now());
      } catch {
        if (alive) setStatus('delayed');
      }
    };

    const logoCache = read<Record<string, string>>(LOGO_KEY);
    if (!logoCache || Date.now() - logoCache.at > 7 * 86_400_000) {
      fetchLogos(symbols).then((logos) => {
        if (!alive || !Object.keys(logos).length) return;
        write(LOGO_KEY, logos);
        setQuotes((prev) => {
          const next = { ...prev };
          for (const [s, logo] of Object.entries(logos)) if (next[s]) next[s] = { ...next[s], logo };
          return next;
        });
      });
    }

    load();
    const t = window.setInterval(load, POLL_MS);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, []);

  return <StocksContext.Provider value={{ quotes, status, lastUpdated }}>{children}</StocksContext.Provider>;
}

export function useStocks(): StocksValue {
  const v = useContext(StocksContext);
  if (!v) throw new Error('useStocks must be used inside <StocksProvider>');
  return v;
}
