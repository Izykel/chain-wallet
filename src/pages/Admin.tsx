import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DepositQueue, KycQueue, WithdrawalQueue } from '../components/admin/Queues';
import { NotificationsPanel } from '../components/admin/NotificationsPanel';
import { Overview } from '../components/admin/Overview';
import { SettingsPanel } from '../components/admin/SettingsPanel';
import { UsersPanel } from '../components/admin/UsersPanel';
import { Button } from '../components/Button';
import { TextField } from '../components/Field';
import { ThemeToggle } from '../components/ThemeToggle';
import { Icon } from '../components/Icon';
import { lockAdmin, unlockAdmin } from '../lib/actions';
import { useAction } from '../hooks/useAction';
import { useAppState } from '../hooks/useAppState';
import { Logo } from '../components/Logo';
import { PageLoader } from '../components/Spinner';
import { REMOTE } from '../lib/supabase';

type Tab = 'overview' | 'kyc' | 'deposits' | 'withdrawals' | 'users' | 'notifications' | 'settings';

export default function Admin() {
  const s = useAppState();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'overview';
  const setTab = (t: Tab) => setParams({ tab: t });

  if (s.session.booting) return <PageLoader />;
  if (!s.session.adminUnlocked) return <AdminGate signedIn={!!s.session.userId} />;

  const counts = {
    kyc: s.kyc.filter((k) => k.status === 'pending').length,
    deposits: s.deposits.filter((d) => d.status === 'pending').length,
    withdrawals: s.withdrawals.filter((w) => w.status === 'pending').length,
  };
  const TABS: { id: Tab; label: string; count?: number }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'kyc', label: 'Verifications', count: counts.kyc },
    { id: 'deposits', label: 'Deposits', count: counts.deposits },
    { id: 'withdrawals', label: 'Withdrawals', count: counts.withdrawals },
    { id: 'users', label: 'Users' },
    { id: 'notifications', label: 'Notifications' },
    { id: 'settings', label: 'Settings' },
  ];

  return (
    <div className="admin">
      <header className="admin__bar">
        <div className="brand">
          <Logo size={32} />
          <span>Chain Wallet</span>
          <span className="badge badge--info">Admin</span>
        </div>
        <div className="row-gap row-gap--sm">
          <ThemeToggle />
          <Link to="/" className="btn btn--ghost btn--sm">
            <span>Open app</span>
          </Link>
          <Button size="sm" variant="secondary" onClick={lockAdmin} icon={<Icon name="lock" size={16} />}>
            Lock
          </Button>
        </div>
      </header>
      <nav className="admin__tabs" aria-label="Admin sections">
        {TABS.map((t) => (
          <button key={t.id} className={`admin__tab ${tab === t.id ? 'is-active' : ''}`} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
            {t.label}
            {!!t.count && <span className="count">{t.count}</span>}
          </button>
        ))}
      </nav>
      <main className="admin__main" id="main">
        <h1 className="t-heading mb-20">{TABS.find((t) => t.id === tab)?.label}</h1>
        {tab === 'overview' && <Overview go={setTab} />}
        {tab === 'kyc' && <KycQueue />}
        {tab === 'deposits' && <DepositQueue />}
        {tab === 'withdrawals' && <WithdrawalQueue />}
        {tab === 'users' && <UsersPanel />}
        {tab === 'notifications' && <NotificationsPanel />}
        {tab === 'settings' && <SettingsPanel />}
      </main>
    </div>
  );
}

function AdminGate({ signedIn }: { signedIn: boolean }) {
  const [code, setCode] = useState('');
  const { run, pending } = useAction();
  if (REMOTE && !signedIn) {
    return (
      <main className="auth">
        <div className="auth__card stack-16">
          <span className="big-icon big-icon--info">
            <Icon name="shield" size={28} />
          </span>
          <h1 className="t-heading center">Admin console</h1>
          <p className="t-body muted center">Sign in with your admin account first. You’ll enter the admin passcode next.</p>
          <Link to="/signin" state={{ from: '/admin' }} className="btn btn--primary btn--lg btn--block">
            Sign in
          </Link>
          <Link to="/" className="link-btn center">
            Back to app
          </Link>
        </div>
      </main>
    );
  }
  return (
    <main className="auth">
      <form className="auth__card stack-16" onSubmit={(e) => { e.preventDefault(); run('unlock', () => unlockAdmin(code)); }}>
        <span className="big-icon big-icon--info">
          <Icon name="shield" size={28} />
        </span>
        <h1 className="t-heading center">Admin console</h1>
        <p className="t-body muted center">Enter the admin passcode to review verifications, deposits and withdrawals.</p>
        <TextField label="Passcode" type="password" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="current-password" hint={REMOTE ? 'Checked on the server. Five wrong tries locks it for 15 minutes.' : 'Set with VITE_ADMIN_PASSCODE (see README).'} />
        <Button type="submit" block size="lg" loading={pending === 'unlock'}>
          Unlock
        </Button>
        <Link to="/" className="link-btn center">
          Back to app
        </Link>
      </form>
    </main>
  );
}
