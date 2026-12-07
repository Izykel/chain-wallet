import { useState } from 'react';
import { reviewDeposit, reviewKyc, reviewWithdrawal } from '../../lib/actions';
import { coinMeta } from '../../lib/coins';
import { formatCrypto, formatDate, formatMoney, shortAddress, timeAgo } from '../../lib/format';
import { useAction } from '../../hooks/useAction';
import { useAppState } from '../../hooks/useAppState';
import type { AppState, Result, ReviewStatus } from '../../types';
import { EmptyState } from '../EmptyState';
import { Segmented } from '../Field';
import { StatusBadge } from '../StatusBadge';
import { CopyButton } from '../CopyButton';
import { ReviewActions } from './ReviewActions';

type Filter = 'pending' | 'all';
const usd = (n: number) => formatMoney(n);
const sym = (asset: string) => (asset === 'usd' ? 'USD' : coinMeta(asset)?.symbol ?? asset);
const amountLabel = (asset: string, amount: number) => (asset === 'usd' ? usd(amount) : formatCrypto(amount, sym(asset)));

function useUserLookup(s: AppState) {
  return (id: string) => s.users.find((u) => u.id === id);
}

function useReview(fn: (id: string, approve: boolean, note?: string) => Promise<Result>) {
  const { run, pending } = useAction();
  return {
    busy: (id: string) => (pending === `${id}:approve` ? 'approve' : pending === `${id}:reject` ? 'reject' : null) as 'approve' | 'reject' | null,
    approve: (id: string) => run(`${id}:approve`, () => fn(id, true)),
    reject: async (id: string, note: string) => (await run(`${id}:reject`, () => fn(id, false, note || undefined))).ok,
  };
}

function FilterBar({ filter, setFilter, count }: { filter: Filter; setFilter: (f: Filter) => void; count: number }) {
  return (
    <Segmented
      label="Filter"
      value={filter}
      onChange={setFilter}
      options={[
        { value: 'pending', label: `Pending (${count})` },
        { value: 'all', label: 'All' },
      ]}
    />
  );
}

const byFilter = <T extends { status: ReviewStatus }>(xs: T[], f: Filter) => (f === 'pending' ? xs.filter((x) => x.status === 'pending') : xs);

// ------------------------------------------------------------ KYC

export function KycQueue() {
  const s = useAppState();
  const user = useUserLookup(s);
  const [filter, setFilter] = useState<Filter>('pending');
  const r = useReview(reviewKyc);
  const list = byFilter(s.kyc, filter);
  const pendingCount = s.kyc.filter((k) => k.status === 'pending').length;
  return (
    <section className="stack-16">
      <FilterBar filter={filter} setFilter={setFilter} count={pendingCount} />
      {list.length === 0 ? (
        <EmptyState icon="idCard" title="No verification requests" body="New submissions will appear here." />
      ) : (
        <div className="admin-cards">
          {list.map((k) => (
            <article key={k.id} className="admin-card">
              <header className="admin-card__head">
                <div>
                  <p className="t-label ink">{k.fullName}</p>
                  <p className="t-caption muted">
                    {user(k.userId)?.email} · {timeAgo(k.createdAt)}
                  </p>
                </div>
                <StatusBadge status={k.status} />
              </header>
              <dl className="admin-dl">
                <div><dt>Date of birth</dt><dd>{k.dob}</dd></div>
                <div><dt>Country</dt><dd>{k.country}</dd></div>
                <div><dt>Address</dt><dd>{k.address}</dd></div>
                <div><dt>Document</dt><dd>{k.docType.replace('_', ' ')} · {k.docNumber}</dd></div>
                <div><dt>Files</dt><dd>{[k.docFileName, k.selfieFileName].filter(Boolean).join(', ')}</dd></div>
                {k.note && <div><dt>Note</dt><dd>{k.note}</dd></div>}
              </dl>
              {k.status === 'pending' && <ReviewActions subject="verification" busy={r.busy(k.id)} onApprove={() => r.approve(k.id)} onReject={(n) => r.reject(k.id, n)} approveLabel="Verify user" />}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

// ------------------------------------------------------------ Deposits

export function DepositQueue() {
  const s = useAppState();
  const user = useUserLookup(s);
  const [filter, setFilter] = useState<Filter>('pending');
  const r = useReview(reviewDeposit);
  const list = byFilter(s.deposits, filter);
  const pendingCount = s.deposits.filter((d) => d.status === 'pending').length;
  return (
    <section className="stack-16">
      <FilterBar filter={filter} setFilter={setFilter} count={pendingCount} />
      {list.length === 0 ? (
        <EmptyState icon="down" title="No deposits to review" />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>User</th>
                <th>Method</th>
                <th>Amount</th>
                <th>Reference</th>
                <th>Requested</th>
                <th>Status</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {list.map((d) => (
                <tr key={d.id}>
                  <td data-label="User">
                    <span className="t-label ink block">{user(d.userId)?.name ?? d.userId}</span>
                    <span className="t-caption muted">{user(d.userId)?.email}</span>
                  </td>
                  <td data-label="Method">{d.method === 'card' ? 'Bank card' : d.method === 'wallet' ? 'Connected wallet' : d.method === 'admin' ? 'Manual credit' : `Crypto · ${d.network ?? ''}`}</td>
                  <td data-label="Amount">
                    <span className="t-label ink block">{amountLabel(d.asset, d.amount)}</span>
                    {d.asset !== 'usd' && <span className="t-caption muted">≈ {usd(d.usdValue)}</span>}
                  </td>
                  <td data-label="Reference">
                    {d.reference ? (
                      <span className="ref">
                        <code>{shortAddress(d.reference, 8, 4)}</code>
                        <CopyButton value={d.reference} label="Copy reference" what="Reference copied" />
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td data-label="Requested">{formatDate(d.createdAt, true)}</td>
                  <td data-label="Status">
                    <StatusBadge status={d.status} />
                  </td>
                  <td data-label="">{d.status === 'pending' && <ReviewActions subject="deposit" busy={r.busy(d.id)} onApprove={() => r.approve(d.id)} onReject={(n) => r.reject(d.id, n)} approveLabel="Confirm & credit" />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// ------------------------------------------------------------ Withdrawals

export function WithdrawalQueue() {
  const s = useAppState();
  const user = useUserLookup(s);
  const [filter, setFilter] = useState<Filter>('pending');
  const r = useReview(reviewWithdrawal);
  const list = byFilter(s.withdrawals, filter);
  const pendingCount = s.withdrawals.filter((w) => w.status === 'pending').length;
  return (
    <section className="stack-16">
      <FilterBar filter={filter} setFilter={setFilter} count={pendingCount} />
      {list.length === 0 ? (
        <EmptyState icon="up" title="No withdrawals to review" />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>User</th>
                <th>Amount</th>
                <th>Destination</th>
                <th>KYC</th>
                <th>Requested</th>
                <th>Status</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {list.map((w) => {
                const u = user(w.userId);
                return (
                  <tr key={w.id}>
                    <td data-label="User">
                      <span className="t-label ink block">{u?.name ?? w.userId}</span>
                      <span className="t-caption muted">{u?.email}</span>
                    </td>
                    <td data-label="Amount">
                      <span className="t-label ink block">{amountLabel(w.asset, w.amount)}</span>
                      {w.asset !== 'usd' && <span className="t-caption muted">≈ {usd(w.usdValue)}</span>}
                    </td>
                    <td data-label="Destination">
                      <span className="ref">
                        <span className="break">{w.kind === 'bank' ? w.destination : shortAddress(w.destination, 8, 6)}</span>
                        {w.kind === 'crypto' && <CopyButton value={w.destination} label="Copy address" what="Address copied" />}
                      </span>
                      {w.network && <span className="t-caption muted block">{w.network}</span>}
                      {w.payoutRef && <span className="t-caption muted block">Payout {shortAddress(w.payoutRef, 8, 4)}</span>}
                    </td>
                    <td data-label="KYC">{u && <StatusBadge status={u.kyc} />}</td>
                    <td data-label="Requested">{formatDate(w.createdAt, true)}</td>
                    <td data-label="Status">
                      <StatusBadge status={w.status} />
                    </td>
                    <td data-label="">{w.status === 'pending' && <ReviewActions subject="withdrawal" busy={r.busy(w.id)} onApprove={() => r.approve(w.id)} onReject={(n) => r.reject(w.id, n)} approveLabel="Approve payout" />}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
