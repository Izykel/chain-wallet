import { useState } from 'react';
import { Button } from '../components/Button';
import { TextField } from '../components/Field';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { PageHeader } from '../components/PageHeader';
import { invest, redeem } from '../lib/actions';
import { accruedInterest, annualised, periodProgress, positionValue } from '../lib/earn';
import { formatDate, parseAmount } from '../lib/format';
import { useAction } from '../hooks/useAction';
import { useAppState, useUser } from '../hooks/useAppState';
import { useMoney } from '../hooks/useMoney';
import { useNow } from '../hooks/useNow';
import type { Investment } from '../types';

export default function Earn() {
  const user = useUser();
  const { settings, investments } = useAppState();
  const money = useMoney();
  const now = useNow(1000);
  const { run, pending } = useAction();
  const [amountStr, setAmountStr] = useState('');
  const [touched, setTouched] = useState(false);
  const [withdrawing, setWithdrawing] = useState<Investment | null>(null);
  const [wStr, setWStr] = useState('');
  const [wAll, setWAll] = useState(true);

  const mine = investments.filter((i) => i.userId === user.id);
  const active = mine.filter((i) => i.status === 'active');
  const closed = mine.filter((i) => i.status === 'closed');
  const totalValue = active.reduce((s, i) => s + positionValue(i, now), 0);
  const totalInterest = active.reduce((s, i) => s + accruedInterest(i, now), 0);

  const amount = parseAmount(amountStr);
  const error = !amountStr ? 'Enter an amount.' : !(amount > 0) ? 'Enter a valid amount.' : amount > user.usd ? 'Amount is more than your wallet balance.' : undefined;
  const projected = amount > 0 ? amount * (settings.earnRatePct / 100) : 0;

  const submit = async () => {
    setTouched(true);
    if (error) return;
    const r = await run('invest', () => invest(user.id, amount));
    if (r.ok) {
      setAmountStr('');
      setTouched(false);
    }
  };

  const openWithdraw = (inv: Investment) => {
    setWithdrawing(inv);
    setWStr(positionValue(inv).toFixed(2));
    setWAll(true);
  };

  const wValue = withdrawing ? positionValue(withdrawing, now) : 0;
  const wAmount = parseAmount(wStr);
  const wError = wAll ? undefined : !(wAmount > 0) ? 'Enter a valid amount.' : wAmount > wValue + 0.005 ? 'More than this position is worth.' : undefined;

  return (
    <div>
      <PageHeader title="Invest / Earn" subtitle="Put idle balance to work. Withdraw anytime." back />

      <div className="earn-hero">
        <div>
          <p className="earn-hero__kicker">{settings.seasonLabel}</p>
          <p className="earn-hero__rate">
            {settings.earnRatePct}% <span>every {settings.earnPeriodDays} days</span>
          </p>
          <p className="earn-hero__sub">≈ {annualised(settings.earnRatePct, settings.earnPeriodDays).toFixed(2)}% per year · accrues daily · no lock-up</p>
        </div>
        <Icon name="earn" size={24} className="earn-hero__icon" />
      </div>

      <div className="grid-2 mt-20">
        <section className="panel" aria-labelledby="inv-h">
          <h2 id="inv-h" className="t-section">
            Invest
          </h2>
          <p className="t-body muted">Wallet balance: {money(user.usd)}</p>
          <form className="stack-16 mt-12" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <TextField
              label="Amount (USD)"
              inputMode="decimal"
              placeholder="0.00"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              error={touched ? error : undefined}
              hint={projected > 0 ? `You’ll earn about ${money(projected)} every ${settings.earnPeriodDays} days` : 'Invest any amount, or all of it.'}
              trailing={
                <button type="button" className="chip-btn" onClick={() => setAmountStr(user.usd.toFixed(2))}>
                  All
                </button>
              }
            />
            <div className="quick-amounts" role="group" aria-label="Quick amounts">
              {[0.25, 0.5, 0.75].map((f) => (
                <button key={f} type="button" className="chip-btn chip-btn--outline" onClick={() => setAmountStr((Math.floor(user.usd * f * 100) / 100).toFixed(2))}>
                  {f * 100}%
                </button>
              ))}
            </div>
            <Button type="submit" block size="lg" loading={pending === 'invest'} disabled={user.status === 'suspended'}>
              Invest {amount > 0 ? money(amount) : ''}
            </Button>
            <p className="t-caption muted">Rate and duration are locked for each investment when you make it. Season rates are set by Chain Wallet and can change for new investments.</p>
          </form>
        </section>

        <section aria-labelledby="pos-h">
          <div className="summary-card">
            <div>
              <p className="t-caption muted">Invested value</p>
              <p className="t-section tabular">{money(totalValue)}</p>
            </div>
            <div>
              <p className="t-caption muted">Interest earned</p>
              <p className="t-section positive tabular">+{money(totalInterest)}</p>
            </div>
          </div>
          <div className="section-head section-head--spaced">
            <h2 id="pos-h" className="t-section">
              Your positions
            </h2>
            {active.length > 1 && (
              <Button
                size="sm"
                variant="secondary"
                loading={pending === 'all'}
                onClick={() =>
                  run('all', async () => {
                    for (const i of active) {
                      const r = await redeem(user.id, i.id);
                      if (!r.ok) return r;
                    }
                    return { ok: true, message: 'All positions returned to your wallet' };
                  })
                }
              >
                Withdraw all
              </Button>
            )}
          </div>
          {active.length === 0 ? (
            <EmptyState icon="earn" title="No active investments" body="Invest from your wallet balance to start earning." />
          ) : (
            <ul className="stack-12">
              {active.map((i) => {
                const { progress, nextAt } = periodProgress(i, now);
                return (
                  <li key={i.id} className="position">
                    <div className="position__top">
                      <div>
                        <p className="t-label ink tabular">{money(positionValue(i, now))}</p>
                        <p className="t-caption muted">
                          {money(i.principal)} at {i.ratePct}% / {i.periodDays}d · {i.season}
                        </p>
                      </div>
                      <Button size="sm" variant="secondary" onClick={() => openWithdraw(i)}>
                        Withdraw
                      </Button>
                    </div>
                    <div className="progress" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Current period progress">
                      <span style={{ width: `${progress * 100}%` }} />
                    </div>
                    <p className="t-caption muted">
                      +{money(accruedInterest(i, now))} earned · period ends {formatDate(nextAt)}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
          {closed.length > 0 && (
            <details className="faq mt-16">
              <summary>Closed positions ({closed.length})</summary>
              <ul className="stack-8">
                {closed.map((i) => (
                  <li key={i.id} className="kv">
                    <span className="t-caption muted">
                      {formatDate(i.startedAt)} → {i.closedAt ? formatDate(i.closedAt) : ''}
                    </span>
                    <span className="t-label ink">{money(i.payout ?? 0)}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      </div>

      <Modal
        open={!!withdrawing}
        onClose={() => setWithdrawing(null)}
        title="Withdraw to wallet"
        description="Funds return to your wallet balance instantly."
        size="sm"
        footer={
          <Button
            block
            loading={pending === 'redeem'}
            onClick={async () => {
              if (!withdrawing || wError) return;
              const full = wAll || wAmount >= wValue - 0.005;
              const r = await run('redeem', () => redeem(user.id, withdrawing.id, full ? undefined : wAmount));
              if (r.ok) setWithdrawing(null);
            }}
            disabled={!!wError}
          >
            Withdraw {wAll ? 'all' : wAmount > 0 ? money(Math.min(wAmount, wValue)) : ''}
          </Button>
        }
      >
        <TextField
          label="Amount (USD)"
          inputMode="decimal"
          value={wAll ? wValue.toFixed(2) : wStr}
          onChange={(e) => {
            setWAll(false);
            setWStr(e.target.value);
          }}
          error={wError}
          hint={`Position value ${money(wValue)}`}
          trailing={
            <button type="button" className="chip-btn" onClick={() => setWAll(true)}>
              All
            </button>
          }
        />
      </Modal>
    </div>
  );
}
