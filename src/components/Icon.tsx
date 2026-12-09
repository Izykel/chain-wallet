import type { CSSProperties } from 'react';
import up from '../assets/icons/up.svg';
import down from '../assets/icons/down.svg';
import earn from '../assets/icons/earn.svg';
import plus from '../assets/icons/plus.svg';
import more from '../assets/icons/more.svg';
import bellBlue from '../assets/icons/bell-blue.svg';
import bell from '../assets/icons/bell.svg';
import settings from '../assets/icons/settings.svg';
import settingsBlue from '../assets/icons/settings-blue.svg';
import chevron from '../assets/icons/chevron.svg';
import check from '../assets/icons/check.svg';
import shield from '../assets/icons/shield.svg';
import help from '../assets/icons/help.svg';
import logout from '../assets/icons/logout.svg';
import eye from '../assets/icons/eye.svg';
import freeze from '../assets/icons/freeze.svg';
import profile from '../assets/icons/profile.svg';
import copy from '../assets/icons/copy.svg';
import navHome from '../assets/icons/nav-home.svg';
import navHomeActive from '../assets/icons/nav-home-active.svg';
import navProfile from '../assets/icons/profile.svg';
import navProfileActive from '../assets/icons/nav-profile-active.svg';
import navCard from '../assets/icons/nav-card.svg';
import navCardActive from '../assets/icons/nav-card-active.svg';
import navWallet from '../assets/icons/nav-wallet.svg';
import navWalletActive from '../assets/icons/nav-wallet-active.svg';

/** Icons exported from the Figma design system (stroke 1.8, colours baked in). */
const FIGMA = {
  up,
  down,
  earn,
  plus,
  more,
  bellBlue,
  bell,
  settings,
  settingsBlue,
  chevron,
  check,
  shield,
  help,
  logout,
  eye,
  freeze,
  profile,
  copy,
  navHome,
  navHomeActive,
  navProfile,
  navProfileActive,
  navCard,
  navCardActive,
  navWallet,
  navWalletActive,
} as const;

/**
 * Additional icons the feature set needs that the design system does not include.
 * Drawn on the same 24px grid with the same 1.8 stroke; they inherit `currentColor`.
 */
const EXTRA: Record<string, JSX.Element> = {
  swap: <path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />,
  back: <path d="M15 5l-7 7 7 7" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  alert: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5M12 16.4v.1" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5M12 7.6v.1" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  bank: <path d="M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18" />,
  creditCard: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 10h18M7 15h4" />
    </>
  ),
  coin: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9 8.5h4.5a2 2 0 0 1 0 4H9h5a2 2 0 0 1 0 4H9zM11 7v1.5M11 16.5V18" />
    </>
  ),
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  refresh: <path d="M20 11a8 8 0 0 0-14.6-4.5M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5M20 20v-4h-4" />,
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14a6.5 6.5 0 0 1 3.5 6" />
    </>
  ),
  grid: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </>
  ),
  ban: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M5.6 5.6l12.8 12.8" />
    </>
  ),
  idCard: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="9" cy="11" r="2" />
      <path d="M6 16a3 3 0 0 1 6 0M14.5 10H18M14.5 13.5H18" />
    </>
  ),
  external: <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />,
  chart: <path d="M4 19h16M7 15l4-4 3 3 5-6" />,
  gift: (
    <>
      <rect x="3.5" y="8" width="17" height="4" rx="1" />
      <path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8M12 8v13M12 8c-1.5-3-5.5-4-5.5-1.5S10 8 12 8zM12 8c1.5-3 5.5-4 5.5-1.5S14 8 12 8z" />
    </>
  ),
  share: <path d="M12 15V4M8 8l4-4 4 4M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4" />
    </>
  ),
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  // Money-movement glyphs for the Home action row: the tray baseline reads as "your wallet",
  // the arrow shows the direction money moves (the pattern most wallet apps use).
  deposit: <path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14" />,
  withdraw: <path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 19.5h14" />,
  // Stacked coins with a rising arrow: staking a balance and watching it grow.
  stake: (
    <>
      <ellipse cx="9" cy="6.5" rx="6" ry="2.5" />
      <path d="M3 6.5v5c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5v-5" />
      <path d="M3 11.5v5c0 1.4 2.7 2.5 6 2.5 1 0 2-.1 2.8-.3" />
      <path d="M15.5 20l5-5M17 15h3.5v3.5" />
    </>
  ),
  upload: <path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />,
  download: <path d="M12 4v12M7 11l5 5 5-5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />,
  // Wallet transfer row, following the convention most crypto wallets share: a diagonal arrow
  // leaving (send) or arriving (receive), so they read differently from Home's deposit/withdraw.
  send: <path d="M6 18L18 6M8 6h10v10" />,
  receive: <path d="M18 6L6 18M16 18H6V8" />,
  // Password visibility: the open eye means "show", the struck-through eye means "hide".
  eyeShow: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeHide: (
    <>
      <path d="M10.6 5.6c.5-.1.9-.1 1.4-.1 6 0 9.5 6.5 9.5 6.5a16.6 16.6 0 0 1-2.6 3.4M6.6 6.6C3.9 8.3 2.5 12 2.5 12S6 18.5 12 18.5c1.8 0 3.5-.6 4.9-1.5" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3.5 3.5l17 17" />
    </>
  ),
};

export type IconName = keyof typeof FIGMA | keyof typeof EXTRA;

interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
  label?: string;
}

/** Single-colour Figma icons → the theme token their baked-in colour came from. */
const TONE: Partial<Record<keyof typeof FIGMA, 'blue' | 'ink' | 'navy' | 'muted' | 'positive'>> = {
  up: 'blue',
  down: 'blue',
  earn: 'blue',
  eye: 'blue',
  freeze: 'blue',
  settingsBlue: 'blue',
  bellBlue: 'ink',
  copy: 'ink',
  plus: 'navy',
  bell: 'muted',
  chevron: 'muted',
  help: 'muted',
  logout: 'muted',
  profile: 'muted',
  settings: 'muted',
  shield: 'muted',
  navHome: 'muted',
  navProfile: 'muted',
  navCard: 'muted',
  navWallet: 'muted',
  check: 'positive',
};

export function Icon({ name, size = 24, className, label }: IconProps) {
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true as const };
  const tone = TONE[name as keyof typeof FIGMA];
  if (tone) {
    const style = { width: size, height: size, '--icon': `url("${FIGMA[name as keyof typeof FIGMA]}")` } as CSSProperties;
    return <span className={`icon icon--${tone}${className ? ` ${className}` : ''}`} style={style} {...a11y} />;
  }
  if (name in FIGMA) {
    return <img src={FIGMA[name as keyof typeof FIGMA]} width={size} height={size} alt={label ?? ''} className={className} draggable={false} {...(label ? {} : { 'aria-hidden': true })} />;
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...a11y}
    >
      {EXTRA[name]}
    </svg>
  );
}
