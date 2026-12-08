import { useCallback, useRef, useState } from 'react';
import type { Result } from '../types';
import { useToast } from './useToast';

/** When the user's own last action ran, so their own notifications aren't toasted twice. */
let actionActive = 0;
let actionEndedAt = 0;
export const userActionJustRan = () => actionActive > 0 || Date.now() - actionEndedAt < 2000;

/**
 * Wraps an async action: tracks loading, shows a success/error toast,
 * and returns whether it succeeded.
 */
export function useAction() {
  const toast = useToast();
  const [pending, setPending] = useState<string | null>(null);
  const busy = useRef(false);

  const run = useCallback(
    async <T,>(key: string, fn: () => Promise<Result<T>>, opts: { silent?: boolean } = {}): Promise<Result<T>> => {
      if (busy.current) return { ok: false, error: 'busy' };
      busy.current = true;
      actionActive += 1;
      setPending(key);
      try {
        const res = await fn();
        if (res.ok) {
          if (!opts.silent && res.message) toast.success(res.message);
        } else toast.error(res.error);
        return res;
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Something went wrong';
        toast.error(msg);
        return { ok: false, error: msg };
      } finally {
        actionActive -= 1;
        actionEndedAt = Date.now();
        busy.current = false;
        setPending(null);
      }
    },
    [toast],
  );

  return { run, pending, isPending: (key: string) => pending === key };
}
