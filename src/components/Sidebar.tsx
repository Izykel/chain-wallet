import { NavLink } from 'react-router-dom';
import { useTheme } from '../hooks/useTheme';
import { Icon } from './Icon';
import { NAV_TABS } from './BottomNav';
import { Logo } from './Logo';

const MORE = [
  { to: '/earn', label: 'Stake & earn', icon: 'stake' as const },
  { to: '/add-balance', label: 'Add Balance', icon: 'down' as const },
  { to: '/withdraw', label: 'Withdraw', icon: 'up' as const },
  { to: '/refer', label: 'Refer & earn', icon: 'gift' as const },
  { to: '/markets', label: 'Markets', icon: 'chart' as const },
  { to: '/activity', label: 'Activity', icon: 'clock' as const },
];

export function Sidebar() {
  const { theme, toggle } = useTheme();
  return (
    <aside className="sidebar" aria-label="Sidebar">
      <div className="brand">
        <Logo size={36} />
        <span>Chain Wallet</span>
      </div>
      <nav className="sidebar__nav" aria-label="Primary">
        {NAV_TABS.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => `side-link ${isActive ? 'is-active' : ''}`}>
            {({ isActive }) => (
              <>
                <Icon name={isActive ? t.activeIcon : t.icon} size={22} />
                <span>{t.label}</span>
              </>
            )}
          </NavLink>
        ))}
        <p className="sidebar__group">Money</p>
        {MORE.map((t) => (
          <NavLink key={t.to} to={t.to} className={({ isActive }) => `side-link side-link--secondary ${isActive ? 'is-current' : ''}`}>
            <span className="side-link__glyph">
              <Icon name={t.icon} size={20} />
            </span>
            <span>{t.label}</span>
          </NavLink>
        ))}
      </nav>
      <button className="side-link side-link--secondary sidebar__theme" onClick={toggle} aria-pressed={theme === 'dark'}>
        <span className="side-link__glyph">
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={20} />
        </span>
        <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
      </button>
    </aside>
  );
}
