import type { Currency } from '../types';

const LOCALE: Record<Currency, string> = { USD: 'en-US', EUR: 'de-DE', GBP: 'en-GB', NGN: 'en-NG' };

/** Format a USD amount in the user's display currency. */
export function formatMoney(usd: number, currency: Currency = 'USD', fx = 1, opts: { compact?: boolean } = {}): string {
  const value = usd * fx;
  if (!Number.isFinite(value)) return '–'; // never show "$NaN" if a price is missing
  return new Intl.NumberFormat(LOCALE[currency], {
    style: 'currency',
    currency,
    notation: opts.compact ? 'compact' : 'standard',
    minimumFractionDigits: opts.compact ? 0 : 2,
    maximumFractionDigits: opts.compact ? 1 : value !== 0 && Math.abs(value) < 1 ? 4 : 2,
  }).format(value);
}

export function formatCrypto(amount: number, symbol: string): string {
  const digits = amount === 0 ? 2 : Math.abs(amount) >= 1000 ? 2 : Math.abs(amount) >= 1 ? 4 : 6;
  return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(amount)} ${symbol}`;
}

export function formatPct(pct: number | null | undefined, signed = true): string {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return '–';
  const s = Math.abs(pct).toFixed(Math.abs(pct) < 10 ? 2 : 1);
  if (!signed) return `${s}%`;
  return `${pct > 0 ? '+' : pct < 0 ? '−' : ''}${s}%`;
}

export function formatDate(ts: number, withTime = false): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  }).format(ts);
}

export function timeAgo(ts: number): string {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return d < 30 ? `${d}d ago` : formatDate(ts);
}

export function shortAddress(addr: string, head = 6, tail = 4): string {
  return addr.length <= head + tail + 3 ? addr : `${addr.slice(0, head)}…${addr.slice(-tail)}`;
}

export function greeting(date = new Date()): string {
  const h = date.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export const roundUsd = (n: number) => Math.round(n * 100) / 100;
export const roundCoin = (n: number) => Math.round(n * 1e8) / 1e8;

export function uid(prefix = ''): string {
  const raw = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2);
  return `${prefix}${raw.replace(/-/g, '').slice(0, 10)}`;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Same rule the database uses for send-by-email. */
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** "$5", "$10,000", "$2.50": dollars without forced cents, for limits and short messages. */
export const usdLabel = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** Parses user-typed amounts like "1,250.50". Returns NaN for invalid input. */
export function parseAmount(input: string): number {
  const clean = input.replace(/,/g, '').trim();
  if (!/^\d*\.?\d*$/.test(clean) || clean === '' || clean === '.') return NaN;
  return Number(clean);
}
