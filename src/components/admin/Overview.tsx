import { useAppState } from '../../hooks/useAppState';
import { usePrices } from '../../hooks/usePrices';
import { positionValue } from '../../lib/earn';
import { formatDate, formatMoney } from '../../lib/format';
import { Icon, type IconName } from '../Icon';

export function Overview({ go }: { go: (tab: 'kyc' | 'deposits' | 'withdrawals' | 'users') => void }) {
  const s = useAppState();
  const { prices } = usePrices();
  const pendingKyc = s.kyc.filter((k) => k.status === 'pending').length;
  const pendingDep = s.deposits.filter((d) => d.status === 'pending');
  const pendingW = s.withdrawals.filter((w) => w.status === 'pending');
  const aum = s.users.reduce((sum, u) => sum + u.usd + Object.entries(u.holdings).reduce((a, [id, amt]) => a + amt * (prices[id] ?? 0), 0), 0);
  const earn = s.investments.filter((i) => i.status === 'active').reduce((a, i) => a + positionValue(i), 0);

  const tiles: { label: string; value: string; sub: string; icon: IconName; tab?: 'kyc' | 'deposits' | 'withdrawals' | 'users' }[] = [
    { label: 'Verifications', value: String(pendingKyc), sub: 'awaiting review', icon: 'idCard', tab: 'kyc' },
    { label: 'Deposits', value: String(pendingDep.length), sub: `${formatMoney(pendingDep.reduce((a, d) => a + d.usdValue, 0))} pending`, icon: 'down', tab: 'deposits' },
    { label: 'Withdrawals', value: String(pendingW.length), sub: `${formatMoney(pendingW.reduce((a, w) => a + w.usdValue, 0))} on hold`, icon: 'up', tab: 'withdrawals' },
    { label: 'Users', value: String(s.users.length), sub: `${s.users.filter((u) => u.status === 'suspended').length} suspended`, icon: 'users', tab: 'users' },
  ];

  return (
    <div className="stack-20">
      <div className="stat-grid">
        {tiles.map((t) => (
          <button key={t.label} className="stat" onClick={() => t.tab && go(t.tab)}>
            <span className="stat__icon">
              <Icon name={t.icon} size={22} />
            </span>
            <span className="t-caption muted">{t.label}</span>
            <span className="stat__value">{t.value}</span>
            <span className="t-caption muted">{t.sub}</span>
          </button>
        ))}
      </div>
      <div className="summary-card">
        <div>
          <p className="t-caption muted">Assets under custody</p>
          <p className="t-section">{formatMoney(aum)}</p>
        </div>
        <div>
          <p className="t-caption muted">In Earn</p>
          <p className="t-section">{formatMoney(earn)}</p>
        </div>
        <div>
          <p className="t-caption muted">Current season</p>
          <p className="t-section">
            {s.settings.earnRatePct}% / {s.settings.earnPeriodDays}d
          </p>
        </div>
      </div>
      <section>
        <h2 className="t-section mb-12">Audit log</h2>
        {s.audit.length === 0 ? (
          <p className="t-body muted">Admin actions will be recorded here.</p>
        ) : (
          <ul className="list-card">
            {s.audit.slice(0, 12).map((a) => (
              <li key={a.id} className="kv kv--row">
                <span>
                  <span className="t-label ink block">{a.action}</span>
                  <span className="t-caption muted">{a.target}</span>
                </span>
                <span className="t-caption muted">{formatDate(a.at, true)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
