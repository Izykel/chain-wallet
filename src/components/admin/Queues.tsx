import { useState } from 'react';
import { reviewDeposit, reviewKyc, reviewWithdrawal } from '../../lib/actions';
import { coinMeta } from '../../lib/coins';
import { explorerTxUrl } from '../../lib/config';
import { formatCrypto, formatDate, formatMoney, parseAmount, shortAddress, timeAgo } from '../../lib/format';
import { useAction } from '../../hooks/useAction';
import { useAppState } from '../../hooks/useAppState';
import { kycFileUrl } from '../../lib/remote';
import { REMOTE } from '../../lib/supabase';
import type { AppState, Deposit, KycRequest, Result, ReviewStatus } from '../../types';
import { Button } from '../Button';
import { EmptyState } from '../EmptyState';
import { Segmented, TextField } from '../Field';
import { Icon } from '../Icon';
import { Modal } from '../Modal';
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
  // Viewer for an uploaded document: a 5-minute signed link, fetched when opened.
  const [viewing, setViewing] = useState<{ title: string; url: string; pdf: boolean } | null>(null);
  const { run: runFile } = useAction();
  const openFile = async (title: string, path: string) => {
    const res = await runFile(path, () => kycFileUrl(path));
    if (res.ok && res.data) setViewing({ title, url: res.data, pdf: path.endsWith('.pdf') });
  };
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
                <div><dt>Files</dt><dd><KycFiles k={k} onOpen={openFile} /></dd></div>
                {k.note && <div><dt>Note</dt><dd>{k.note}</dd></div>}
              </dl>
              {k.status === 'pending' && <ReviewActions subject="verification" busy={r.busy(k.id)} onApprove={() => r.approve(k.id)} onReject={(n) => r.reject(k.id, n)} approveLabel="Verify user" />}
            </article>
          ))}
        </div>
      )}
      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing?.title ?? ''} description="This link expires in 5 minutes." size="lg">
        {viewing &&
          (viewing.pdf ? (
            <a className="ink-blue t-label" href={viewing.url} target="_blank" rel="noopener noreferrer">
              Open PDF in a new tab <Icon name="external" size={14} />
            </a>
          ) : (
            <img className="kyc-image" src={viewing.url} alt={viewing.title} referrerPolicy="no-referrer" />
          ))}
      </Modal>
    </section>
  );
}

function KycFiles({ k, onOpen }: { k: KycRequest; onOpen: (title: string, path: string) => void }) {
  if (k.filesDeletedAt) return <span className="muted">Deleted {formatDate(k.filesDeletedAt)} (kept 5 days after review)</span>;
  if (!REMOTE || (!k.docPath && !k.selfiePath)) return <span>{[k.docFileName, k.selfieFileName].filter(Boolean).join(', ') || 'None'}{REMOTE ? ' (not uploaded)' : ''}</span>;
  return (
    <span className="row-gap">
      {k.docPath && (
        <Button size="sm" variant="secondary" onClick={() => onOpen(`Document · ${k.fullName}`, k.docPath!)}>
          View document
        </Button>
      )}
      {k.selfiePath && (
        <Button size="sm" variant="secondary" onClick={() => onOpen(`Selfie · ${k.fullName}`, k.selfiePath!)}>
          View selfie
        </Button>
      )}
    </span>
  );
}

// ------------------------------------------------------------ Deposits

export function DepositQueue() {
  const s = useAppState();
  const user = useUserLookup(s);
  const [filter, setFilter] = useState<Filter>('pending');
  const r = useReview(reviewDeposit);
  const { run, pending } = useAction();
  // Crypto deposits: the admin confirms how much actually arrived before crediting.
  const [confirming, setConfirming] = useState<Deposit | null>(null);
  const [received, setReceived] = useState('');
  const receivedAmount = parseAmount(received);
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
                      '–'
                    )}
                  </td>
                  <td data-label="Requested">{formatDate(d.createdAt, true)}</td>
                  <td data-label="Status">
                    <StatusBadge status={d.status} />
                  </td>
                  <td data-label="">
                    {d.status === 'pending' && (
                      <ReviewActions
                        subject="deposit"
                        busy={r.busy(d.id)}
                        onApprove={() => {
                          if (d.asset === 'usd') return r.approve(d.id);
                          setReceived(String(d.amount));
                          setConfirming(d);
                        }}
                        onReject={(n) => r.reject(d.id, n)}
                        approveLabel="Confirm & credit"
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal
        open={!!confirming}
        onClose={() => setConfirming(null)}
        title="Confirm amount received"
        description="Check the transaction on the block explorer and enter what actually arrived. The user is credited that amount in the coin, not in cash."
        size="sm"
        footer={
          <div className="row-gap">
            <Button variant="secondary" onClick={() => setConfirming(null)}>
              Cancel
            </Button>
            <Button
              variant="success"
              loading={pending === 'confirm-deposit'}
              onClick={async () => {
                if (!confirming) return;
                const res = await run('confirm-deposit', () => reviewDeposit(confirming.id, true, undefined, receivedAmount));
                if (res.ok) setConfirming(null);
              }}
            >
              Credit {receivedAmount > 0 && confirming ? amountLabel(confirming.asset, receivedAmount) : ''}
            </Button>
          </div>
        }
      >
        {confirming && (
          <div className="stack-16">
            <dl className="quote">
              <div>
                <dt>User</dt>
                <dd>{user(confirming.userId)?.email}</dd>
              </div>
              <div>
                <dt>Network</dt>
                <dd>{confirming.network ?? sym(confirming.asset)}</dd>
              </div>
              <div>
                <dt>User says they sent</dt>
                <dd className="t-label ink">{amountLabel(confirming.asset, confirming.amount)}</dd>
              </div>
              {confirming.reference && (
                <div>
                  <dt>Transaction</dt>
                  <dd>
                    {explorerTxUrl(confirming.network, confirming.reference) ? (
                      <a className="ink-blue t-label" href={explorerTxUrl(confirming.network, confirming.reference)} target="_blank" rel="noopener noreferrer">
                        {shortAddress(confirming.reference, 8, 4)} <Icon name="external" size={14} />
                      </a>
                    ) : (
                      <code>{shortAddress(confirming.reference, 8, 4)}</code>
                    )}
                  </dd>
                </div>
              )}
            </dl>
            <TextField
              label={`Amount received (${sym(confirming.asset)})`}
              inputMode="decimal"
              value={received}
              onChange={(e) => setReceived(e.target.value)}
              error={received && !(receivedAmount > 0) ? 'Enter a valid amount.' : undefined}
              hint={
                receivedAmount > 0 && receivedAmount !== confirming.amount
                  ? `Differs from what the user entered. They’ll be told the amount that arrived.`
                  : 'Change this if a different amount arrived (e.g. network fees were taken).'
              }
            />
          </div>
        )}
      </Modal>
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
