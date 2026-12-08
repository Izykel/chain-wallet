import { useState } from 'react';
import type { Transaction } from '../types';
import { timeAgo } from '../lib/format';
import { useAppState } from '../hooks/useAppState';
import { MASK, useHideBalance } from '../hooks/useHideBalance';
import { useMoney } from '../hooks/useMoney';
import { Icon, type IconName } from './Icon';
import { StatusBadge } from './StatusBadge';
import { EmptyState } from './EmptyState';
import { DepositModal } from './DepositModal';
import { ReceiptModal } from './ReceiptModal';

const ICON: Record<Transaction['type'], IconName> = {
  deposit: 'down',
  withdrawal: 'up',
  send: 'up',
  transfer_out: 'up',
  transfer_in: 'down',
  swap: 'swap',
  invest: 'stake',
  redeem: 'stake',
  card_fee: 'creditCard',
  admin_credit: 'down',
  bonus: 'gift',
  referral: 'gift',
};

export function ActivityList({ items, limit }: { items: Transaction[]; limit?: number }) {
  const money = useMoney();
  const { transfers = [], deposits, session } = useAppState();
  const hidden = useHideBalance();
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const [depositId, setDepositId] = useState<string | null>(null);
  const list = limit ? items.slice(0, limit) : items;
  // Transfers by email made since receipts were added link to theirs.
  const receiptFor = (t: Transaction) => ((t.type === 'transfer_in' || t.type === 'transfer_out') && t.refId ? transfers.find((r) => r.id === t.refId) : undefined);
  const depositFor = (t: Transaction) => ((t.type === 'deposit' || t.type === 'admin_credit') && t.refId ? deposits.find((d) => d.id === t.refId) : undefined);
  if (!list.length) return <EmptyState icon="clock" title="No activity yet" body="Deposits, swaps and withdrawals will show up here." />;
  return (
    <>
      <ul className="list-card activity">
        {list.map((t) => {
          const receipt = receiptFor(t);
          const deposit = receipt ? undefined : depositFor(t);
          return (
            <li key={t.id} className={`activity__row${receipt || deposit ? ' activity__row--link' : ''}`}>
              {receipt && <button type="button" className="activity__hit" aria-label={`View receipt: ${t.title}`} onClick={() => setReceiptId(receipt.id)} />}
              {deposit && <button type="button" className="activity__hit" aria-label={`${deposit.status === 'pending' ? 'Track' : 'View'} deposit: ${t.title}`} onClick={() => setDepositId(deposit.id)} />}
              <span className="activity__icon">
                {ICON[t.type] === 'up' || ICON[t.type] === 'down' || ICON[t.type] === 'earn' ? <Icon name={ICON[t.type]} size={20} /> : <Icon name={ICON[t.type]} size={20} className="ink-blue" />}
              </span>
              <span className="activity__main">
                <span className="t-label ink">{t.title}</span>
                <span className="t-caption muted">
                  {t.detail} · {timeAgo(t.createdAt)}
                </span>
              </span>
              <span className="activity__end">
                {t.usd !== 0 && <span className={`t-label ${t.usd > 0 ? 'positive' : 'ink'}`}>{hidden ? MASK : `${t.usd > 0 ? '+' : '−'}${money(Math.abs(t.usd))}`}</span>}
                {t.status !== 'completed' && <StatusBadge status={t.status} />}
                {receipt && <span className="t-caption ink-blue">Receipt</span>}
                {deposit && deposit.status === 'pending' && <span className="t-caption ink-blue">Track</span>}
              </span>
            </li>
          );
        })}
      </ul>
      <ReceiptModal transfer={transfers.find((r) => r.id === receiptId) ?? null} viewerId={session.userId ?? ''} onClose={() => setReceiptId(null)} />
      <DepositModal deposit={deposits.find((d) => d.id === depositId) ?? null} onClose={() => setDepositId(null)} />
    </>
  );
}
