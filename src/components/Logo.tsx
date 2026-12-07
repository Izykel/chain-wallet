import { useId } from 'react';

/**
 * Chain Wallet mark: three linked rings (a chain, seen at an angle), drawn from the brand artwork.
 * Transparent background; colours come from CSS variables so it suits both themes:
 * deeper rings in light mode, brighter glowing rings in dark mode.
 */
export function Logo({ size = 32, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  const ring = (n: 1 | 2 | 3, cx: number, cy: number) => (
    <ellipse cx={cx} cy={cy} rx="18.5" ry="20.5" transform={`rotate(-24 ${cx} ${cy})`} fill="none" stroke={`url(#${id}r${n})`} strokeWidth="3.5" />
  );
  const stops = (n: 1 | 2 | 3) => (
    <>
      <stop offset="0" style={{ stopColor: `var(--logo-${n}a)` }} />
      <stop offset="1" style={{ stopColor: `var(--logo-${n}b)` }} />
    </>
  );
  return (
    <svg className={`logo ${className ?? ''}`} width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Chain Wallet">
      <defs>
        <linearGradient id={`${id}r1`} x1="0" y1="0" x2="1" y2="1">
          {stops(1)}
        </linearGradient>
        <linearGradient id={`${id}r2`} x1="0" y1="0" x2="1" y2="1">
          {stops(2)}
        </linearGradient>
        <linearGradient id={`${id}r3`} x1="0.15" y1="0" x2="0.85" y2="1">
          {stops(3)}
        </linearGradient>
        <filter id={`${id}glow`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
      </defs>
      {/* soft halo behind the front ring (visible in dark mode) */}
      <ellipse cx="36" cy="35.5" rx="18.5" ry="20.5" transform="rotate(-24 36 35.5)" fill="none" style={{ stroke: 'var(--logo-glow)' }} strokeWidth="5" filter={`url(#${id}glow)`} />
      <g className="logo__back">{ring(1, 27, 28)}</g>
      <g className="logo__mid">{ring(2, 31.5, 31.75)}</g>
      {ring(3, 36, 35.5)}
    </svg>
  );
}
