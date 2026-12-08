import { useMemo, useState } from 'react';
import { creditUser, setUserSuspended } from '../../lib/actions';
import { SUPPORTED_COINS, coinMeta } from '../../lib/coins';
import { formatCrypto, formatDate, formatMoney, parseAmount } from '../../lib/format';
import { useAction } from '../../hooks/useAction';
import { useAppState } from '../../hooks/useAppState';
import { usePrices } from '../../hooks/usePrices';
import { useStocks } from '../../hooks/useStocks';
import type { User } from '../../types';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { Segmented, SelectField, TextArea, TextField } from '../Field';
import { Modal } from '../Modal';
import { StatusBadge } from '../StatusBadge';

type CreditKind = 'crypto' | 'usd';
interface CreditForm {
  kind: CreditKind;
  coin: string;
  amount: string;
  note: string;
}
const EMPTY_CREDIT: CreditForm = { kind: 'crypto', coin: 'bitcoin', amount: '', note: '' };

export function UsersPanel() {
  const { users } = useAppState();
  const { prices } = usePrices();
  const { quotes } = useStocks();
  const { run, pending } = useAction();
  const [q, setQ] = useState('');
  const [suspendFor, setSuspendFor] = useState<User | null>(null);
  const [reason, setReason] = useState('');
  const [creditFor, setCreditFor] = useState<User | null>(null);
  const [credit, setCredit] = useState<CreditForm>(EMPTY_CREDIT);

  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return users.filter((u) => !term || u.name.toLowerCase().includes(term) || u.email.toLowerCase().includes(term));
  }, [users, q]);

  const value = (u: User) =>
    u.usd +
    Object.entries(u.holdings).reduce((s, [id, amt]) => s + amt * (prices[id] ?? 0), 0) +
    Object.entries(u.stocks ?? {}).reduce((s, [sym, n]) => s + n * (quotes[sym]?.price ?? 0), 0);
  const creditAsset = credit.kind === 'usd' ? 'usd' : credit.coin;
  const creditCoin = credit.kind === 'usd' ? undefined : coinMeta(credit.coin);
  const creditAmount = parseAmount(credit.amount);
  const coinPrice = prices[credit.coin] ?? 0;
  const creditUsd = credit.kind === 'usd' ? creditAmount || 0 : (creditAmount || 0) * coinPrice;
  const creditLabel = creditAmount > 0 ? (credit.kind === 'usd' ? formatMoney(creditAmount) : formatCrypto(creditAmount, creditCoin!.symbol)) : '';

  return (
    <section className="stack-16">
      <TextField label="Search users" type="search" placeholder="Name or email" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>User</th>
              <th>Status</th>
              <th>KYC</th>
              <th>Cash</th>
              <th>Portfolio</th>
              <th>Joined</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {list.map((u) => (
              <tr key={u.id} className={u.status === 'suspended' ? 'is-muted' : ''}>
                <td data-label="User">
                  <span className="user-cell">
                    <Avatar user={u} size={32} />
                    <span>
                      <span className="t-label ink block">{u.name}</span>
                      <span className="t-caption muted block">{u.email}</span>
                      {u.referredBy && <span className="t-caption muted">Referred by {users.find((r) => r.id === u.referredBy)?.name ?? 'unknown'}{u.referralRewardedAt ? ' · reward paid' : ''}</span>}
                    </span>
                  </span>
                </td>
                <td data-label="Status">
                  <StatusBadge status={u.status} />
                  {u.suspendReason && <span className="t-caption muted block">{u.suspendReason}</span>}
                </td>
                <td data-label="KYC">
                  <StatusBadge status={u.kyc === 'pending' ? 'pending' : u.kyc} />
                </td>
                <td data-label="Cash">{formatMoney(u.usd)}</td>
                <td data-label="Portfolio">{formatMoney(value(u))}</td>
                <td data-label="Joined">{formatDate(u.joinedAt)}</td>
                <td data-label="">
                  <div className="row-gap row-gap--sm">
                    <Button size="sm" variant="secondary" onClick={() => { setCredit(EMPTY_CREDIT); setCreditFor(u); }}>
                      Add balance
                    </Button>
                    {u.status === 'active' ? (
                      <Button size="sm" variant="danger" onClick={() => { setReason(''); setSuspendFor(u); }}>
                        Suspend
                      </Button>
                    ) : (
                      <Button size="sm" variant="success" loading={pending === `re:${u.id}`} onClick={() => run(`re:${u.id}`, () => setUserSuspended(u.id, false))}>
                        Reinstate
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal
        open={!!suspendFor}
        onClose={() => setSuspendFor(null)}
        title={`Suspend ${suspendFor?.name}?`}
        description="The user can still sign in and see balances, but all money movement is blocked."
        size="sm"
        footer={
          <div className="row-gap">
            <Button variant="secondary" onClick={() => setSuspendFor(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={pending === 'suspend'}
              onClick={async () => {
                if (!suspendFor) return;
                const r = await run('suspend', () => setUserSuspended(suspendFor.id, true, reason));
                if (r.ok) setSuspendFor(null);
              }}
            >
              Suspend account
            </Button>
          </div>
        }
      >
        <TextArea label="Reason (shown to the user)" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Suspicious activity under review" />
      </Modal>

      <Modal
        open={!!creditFor}
        onClose={() => setCreditFor(null)}
        title={`Add balance · ${creditFor?.name}`}
        description="Use after confirming a crypto deposit or an off-platform payment. Recorded in the audit log."
        footer={
          <Button
            block
            loading={pending === 'credit'}
            onClick={async () => {
              if (!creditFor) return;
              const r = await run('credit', () => creditUser(creditFor.id, creditAsset, creditAmount, creditUsd, credit.note));
              if (r.ok) setCreditFor(null);
            }}
          >
            Credit {creditLabel}
          </Button>
        }
      >
        <div className="stack-16">
          <Segmented<CreditKind>
            label="Credit as"
            value={credit.kind}
            onChange={(kind) => setCredit({ ...credit, kind, amount: '' })}
            options={[
              { value: 'crypto', label: 'Crypto' },
              { value: 'usd', label: 'Cash (USD)' },
            ]}
          />
          {credit.kind === 'crypto' && (
            <SelectField label="Coin received" value={credit.coin} onChange={(e) => setCredit({ ...credit, coin: e.target.value })}>
              {SUPPORTED_COINS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.symbol})
                </option>
              ))}
            </SelectField>
          )}
          <TextField
            label={credit.kind === 'usd' ? 'Amount (USD)' : `Amount received (${creditCoin?.symbol})`}
            inputMode="decimal"
            placeholder={credit.kind === 'usd' ? '0.00' : '0.00000000'}
            value={credit.amount}
            onChange={(e) => setCredit({ ...credit, amount: e.target.value })}
            hint={
              credit.kind === 'usd'
                ? 'Added to the cash balance.'
                : coinPrice > 0
                  ? `${creditAmount > 0 ? `≈ ${formatMoney(creditUsd)} · ` : ''}1 ${creditCoin?.symbol} = ${formatMoney(coinPrice)}. Added to the user’s ${creditCoin?.symbol} balance, not cash.`
                  : `Added to the user’s ${creditCoin?.symbol} balance, not cash. Live price unavailable, so the USD value is recorded as $0.`
            }
          />
          <TextField
            label="Reference / note"
            value={credit.note}
            onChange={(e) => setCredit({ ...credit, note: e.target.value })}
            placeholder={credit.kind === 'usd' ? 'e.g. Bank transfer ref 0045821' : 'e.g. Transaction hash 0x3f…'}
          />
        </div>
      </Modal>
    </section>
  );
}
