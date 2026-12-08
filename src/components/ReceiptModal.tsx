import { coinMeta } from '../lib/coins';
import { formatCrypto, formatDate, formatMoney } from '../lib/format';
import type { Transfer } from '../types';
import { Button } from './Button';
import { CopyButton } from './CopyButton';
import { Icon } from './Icon';
import { Modal } from './Modal';

/**
 * Receipt for an in-app transfer by email. Shown straight after sending, and from Activity for both
 * the sender and the recipient. "Print or save PDF" prints only the receipt (see @media print).
 */
export function ReceiptModal({ transfer, viewerId, onClose }: { transfer: Transfer | null; viewerId: string; onClose: () => void }) {
  if (!transfer) return null;
  const t = transfer;
  const sent = t.senderId === viewerId;
  const isUsd = t.asset === 'usd';
  const symbol = isUsd ? 'USD' : coinMeta(t.asset)?.symbol ?? t.asset.toUpperCase();
  const amount = isUsd ? formatMoney(t.amount) : formatCrypto(t.amount, symbol);
  const assetName = isUsd ? 'Cash (USD)' : `${coinMeta(t.asset)?.name ?? symbol} (${symbol})`;

  return (
    <Modal
      open
      onClose={onClose}
      title="Transfer receipt"
      size="sm"
      footer={
        <div className="row-gap receipt__actions">
          <Button variant="secondary" onClick={() => window.print()}>
            Print or save PDF
          </Button>
          <Button onClick={onClose}>Done</Button>
        </div>
      }
    >
      <div className="receipt stack-16">
        <div className="receipt__head">
          <span className="receipt__mark" aria-hidden="true">
            <Icon name="check" size={24} />
          </span>
          <p className="t-caption muted">{sent ? `You sent ${t.recipientName.split(' ')[0]}` : `${t.senderName.split(' ')[0]} sent you`}</p>
          <p className="receipt__amount">{amount}</p>
          {!isUsd && <p className="t-caption muted">≈ {formatMoney(t.usdValue)} at the time of sending</p>}
        </div>
        <dl className="quote">
          <div>
            <dt>Status</dt>
            <dd className="t-label positive">Completed</dd>
          </div>
          <div>
            <dt>Reference</dt>
            <dd>
              <span className="ref">
                <code>{t.reference}</code>
                <CopyButton value={t.reference} label="Copy reference" what="Reference copied" />
              </span>
            </dd>
          </div>
          <div>
            <dt>Date</dt>
            <dd>{formatDate(t.createdAt, true)}</dd>
          </div>
          <div>
            <dt>From</dt>
            <dd>
              <span className="t-label ink block">{t.senderName}</span>
              <span className="t-caption muted">{t.senderEmail}</span>
            </dd>
          </div>
          <div>
            <dt>To</dt>
            <dd>
              <span className="t-label ink block">{t.recipientName}</span>
              <span className="t-caption muted">{t.recipientEmail}</span>
            </dd>
          </div>
          <div>
            <dt>Asset</dt>
            <dd>{assetName}</dd>
          </div>
          <div>
            <dt>Amount</dt>
            <dd className="t-label ink">{amount}</dd>
          </div>
          <div>
            <dt>Fee</dt>
            <dd>Free</dd>
          </div>
          {t.note && (
            <div>
              <dt>Note</dt>
              <dd>“{t.note}”</dd>
            </div>
          )}
        </dl>
        <p className="t-caption muted center">In-app transfer between Chain Wallet accounts. Keep the reference if you contact support.</p>
      </div>
    </Modal>
  );
}
