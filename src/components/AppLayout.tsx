import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { CARD_SETTLEMENT_MS, finalizeCardActivation } from '../lib/actions';
import { useAppState, useCurrentUser } from '../hooks/useAppState';
import { PageLoader } from './Spinner';
import { BottomNav } from './BottomNav';
import { Sidebar } from './Sidebar';
import { Icon } from './Icon';

/** Authenticated user shell: sidebar on desktop, pill navigation on phones/tablets. */
export function AppLayout() {
  const user = useCurrentUser();
  const booting = useAppState().session.booting;
  const location = useLocation();

  // Simulated payment-processor confirmation for card activation (survives reloads).
  const pendingSince = user?.card.status === 'pending' ? user.card.pendingSince ?? 0 : null;
  useEffect(() => {
    if (pendingSince === null || !user) return;
    const wait = Math.max(0, pendingSince + CARD_SETTLEMENT_MS - Date.now());
    const t = setTimeout(() => finalizeCardActivation(user.id), wait);
    return () => clearTimeout(t);
  }, [pendingSince, user]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  if (booting) return <PageLoader />;
  if (!user) return <Navigate to="/signin" replace state={{ from: location.pathname }} />;

  return (
    <div className="shell">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <Sidebar />
      <main id="main" className="main" tabIndex={-1}>
        {user.status === 'suspended' && (
          <div className="banner banner--negative" role="alert">
            <Icon name="ban" size={20} />
            <span>
              <strong>Account suspended.</strong> {user.suspendReason ?? 'Contact support to resolve this.'} Money movement is disabled.
            </span>
          </div>
        )}
        <div className="page" key={location.pathname}>
          <Outlet />
        </div>
      </main>
      <BottomNav />
    </div>
  );
}
