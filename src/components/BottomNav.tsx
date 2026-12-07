import { NavLink } from 'react-router-dom';
import { Icon, type IconName } from './Icon';

export const NAV_TABS: { to: string; label: string; icon: IconName; activeIcon: IconName }[] = [
  { to: '/', label: 'Home', icon: 'navHome', activeIcon: 'navHomeActive' },
  { to: '/card', label: 'Card', icon: 'navCard', activeIcon: 'navCardActive' },
  { to: '/wallet', label: 'Wallet', icon: 'navWallet', activeIcon: 'navWalletActive' },
  { to: '/profile', label: 'Profile', icon: 'navProfile', activeIcon: 'navProfileActive' },
];

/** "Navigation / Pill" — adaptive pill: active tab expands to 116px with gradient + label. */
export function BottomNav() {
  return (
    <nav className="pill-nav" aria-label="Primary">
      {NAV_TABS.map((t) => (
        <NavLink key={t.to} to={t.to} end={t.to === '/'} aria-label={t.label} className={({ isActive }) => `pill-nav__tab ${isActive ? 'is-active' : ''}`}>
          {({ isActive }) => (
            <>
              <span className="pill-nav__bg" aria-hidden />
              <Icon name={isActive ? t.activeIcon : t.icon} size={24} className="pill-nav__icon" />
              <span className="pill-nav__label">{t.label}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
