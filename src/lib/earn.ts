import type { Investment } from '../types';

const DAY = 86_400_000;

/**
 * Simple (non-compounding) interest that accrues continuously at
 * `ratePct` per `periodDays`. Terms are locked when the position opens,
 * so admin changes to the season rate only affect new positions.
 */
export function accruedInterest(inv: Investment, now = Date.now()): number {
  if (inv.status !== 'active') return 0;
  const days = Math.max(0, (now - inv.startedAt) / DAY);
  return inv.principal * (inv.ratePct / 100) * (days / inv.periodDays);
}

export function positionValue(inv: Investment, now = Date.now()): number {
  return inv.principal + accruedInterest(inv, now);
}

/** Progress (0-1) through the current interest period and the next period boundary. */
export function periodProgress(inv: Investment, now = Date.now()): { progress: number; nextAt: number; periodsDone: number } {
  const len = inv.periodDays * DAY;
  const elapsed = Math.max(0, now - inv.startedAt);
  const periodsDone = Math.floor(elapsed / len);
  return { progress: (elapsed % len) / len, nextAt: inv.startedAt + (periodsDone + 1) * len, periodsDone };
}

/** Effective annual yield for display (simple). */
export const annualised = (ratePct: number, periodDays: number) => (ratePct * 365) / periodDays;
