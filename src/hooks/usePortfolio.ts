import { useMemo } from 'react';
import { SUPPORTED_COINS } from '../lib/coins';
import { positionValue } from '../lib/earn';
import { SUPPORTED_STOCKS, type StockQuote } from '../lib/stocks';
import type { CoinMarket, User } from '../types';
import { useAppState } from './useAppState';
import { usePrices } from './usePrices';
import { useStocks } from './useStocks';

export interface Holding {
  market: CoinMarket;
  amount: number;
  value: number;
}

export interface StockHolding {
  quote: StockQuote;
  shares: number;
  value: number;
}

export function usePortfolio(user: User) {
  const { markets } = usePrices();
  const { quotes } = useStocks();
  const { investments } = useAppState();
  return useMemo(() => {
    const holdings: Holding[] = SUPPORTED_COINS.filter((c) => (user.holdings[c.id] ?? 0) > 0).map((c) => {
      const market = markets[c.id];
      const amount = user.holdings[c.id];
      return { market, amount, value: amount * (market?.price ?? 0) };
    });
    holdings.sort((a, b) => b.value - a.value);
    const cryptoValue = holdings.reduce((s, h) => s + h.value, 0);
    const owned = user.stocks ?? {};
    const stockHoldings: StockHolding[] = SUPPORTED_STOCKS.filter((st) => (owned[st.symbol] ?? 0) > 0 && quotes[st.symbol]).map((st) => {
      const quote = quotes[st.symbol];
      const shares = owned[st.symbol];
      return { quote, shares, value: shares * quote.price };
    });
    stockHoldings.sort((a, b) => b.value - a.value);
    const stockValue = stockHoldings.reduce((s, h) => s + h.value, 0);
    const earning = investments.filter((i) => i.userId === user.id && i.status === 'active');
    const earnValue = earning.reduce((s, i) => s + positionValue(i), 0);
    return { holdings, cryptoValue, stockHoldings, stockValue, cash: user.usd, total: user.usd + cryptoValue + stockValue, earnValue };
  }, [user, markets, quotes, investments]);
}
