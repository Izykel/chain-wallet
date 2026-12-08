import { useEffect, useRef } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { CARD_SETTLEMENT_MS, finalizeCardActivation } from '../lib/actions';
import { userActionJustRan } from '../hooks/useAction';
import { useAppState, useCurrentUser } from '../hooks/useAppState';
import { useToast } from '../hooks/useToast';
import { PageLoader } from './Spinner';
import { BottomNav } from './BottomNav';
import { Sidebar } from './Sidebar';
import { Icon } from './Icon';

/** Authenticated user shell: sidebar on desktop, pill navigation on phones/tablets. */
export function AppLayout() {
  const user = useCurrentUser();
  const { session, notifications } = useAppState();
  const booting = session.booting;
  const location = useLocation();
  const toast = useToast();

  // Toast notifications that arrive while the app is open (a deposit approved, a withdrawal
  // rejected, a transfer received). Ones already there on load, or caused by the user's own
  // action (which already showed its own toast), only go to the bell.
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!user) {
      seen.current = null;
      return;
    }
    const mine = notifications.filter((n) => n.userId === user.id);
    if (!seen.current) {
      seen.current = new Set(mine.map((n) => n.id));
      return;
    }
    const fresh = mine.filter((n) => !seen.current!.has(n.id));
    fresh.forEach((n) => seen.current!.add(n.id));
    if (userActionJustRan()) return;
    for (const n of fresh.filter((x) => !x.read).slice(0, 3)) {
      const text = `${n.title}. ${n.body}`;
      if (n.tone === 'success') toast.success(text);
      else if (n.tone === 'error' || n.tone === 'warning') toast.error(text);
      else toast.info(text);
    }
  }, [notifications, user, toast]);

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
