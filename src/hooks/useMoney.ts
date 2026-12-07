import { useCallback } from 'react';
import { formatMoney } from '../lib/format';
import { useCurrentUser } from './useAppState';
import { usePrices } from './usePrices';

/** Returns a formatter that renders USD amounts in the user's chosen display currency. */
export function useMoney() {
  const user = useCurrentUser();
  const { fx } = usePrices();
  const currency = user?.prefs.currency ?? 'USD';
  const rate = fx[currency] ?? 1;
  return useCallback((usd: number, opts?: { compact?: boolean }) => formatMoney(usd, currency, rate, opts), [currency, rate]);
}
