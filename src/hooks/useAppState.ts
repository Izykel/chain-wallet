import { useSyncExternalStore } from 'react';
import { getState, subscribe } from '../lib/store';
import type { AppState, User } from '../types';

export function useAppState(): AppState {
  return useSyncExternalStore(subscribe, getState, getState);
}

export function useCurrentUser(): User | undefined {
  const s = useAppState();
  return s.users.find((u) => u.id === s.session.userId);
}

/** Use inside routes guarded by RequireUser — the user always exists there. */
export function useUser(): User {
  const u = useCurrentUser();
  if (!u) throw new Error('useUser called outside an authenticated route');
  return u;
}
