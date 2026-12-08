import { coinMeta } from '../lib/coins';
import { formatCrypto, formatDate, shortAddress } from '../lib/format';
import { useMoney } from '../hooks/useMoney';
import type { Deposit } from '../types';
import { Button } from './Button';
import { CopyButton } from './CopyButton';
import { Icon } from './Icon';
import { Modal } from './Modal';

type StepState = 'done' | 'current' | 'upcoming' | 'failed';
interface Step {
  title: string;
  detail: string;
  state: StepState;
}

const METHOD_LABEL: Record<Deposit['method'], string> = {
  card: 'Bank card',
  crypto: 'Crypto transfer',
  wallet: 'Connected wallet',
  admin: 'Added by Chain Wallet',
};

/** Submitted → Being reviewed → Credited (or Rejected), with times. */
export function depositSteps(d: Deposit, amount: string): Step[] {
  const submitted: Step = { title: 'Submitted', detail: formatDate(d.createdAt, true), state: 'done' };
  if (d.method === 'admin') {
    return [{ title: 'Credited', detail: `${amount} added to your balance · ${formatDate(d.createdAt, true)}`, state: 'done' }];
  }
  if (d.status === 'pending') {
    return [
      submitted,
      { title: 'Being reviewed', detail: 'Our team is confirming your deposit. This usually takes a few hours.', state: 'current' },
      { title: 'Credited', detail: `${amount} will be added to your balance.`, state: 'upcoming' },
    ];
  }
  const reviewed = d.reviewedAt ? formatDate(d.reviewedAt, true) : '';
  if (d.status === 'approved') {
    return [
      submitted,
      { title: 'Reviewed', detail: reviewed || 'Confirmed by our team', state: 'done' },
      { title: 'Credited', detail: `${amount} added to your balance.`, state: 'done' },
    ];
  }
  return [
    submitted,
    { title: 'Reviewed', detail: reviewed || 'Checked by our team', state: 'done' },
    { title: 'Rejected', detail: d.note || 'We could not confirm this deposit. Contact support if you think this is a mistake.', state: 'failed' },
  ];
}

export function DepositProgress({ steps }: { steps: Step[] }) {
  return (
    <ol className="timeline" aria-label="Deposit progress">
      {steps.map((s) => (
        <li key={s.title} className={`tl-step tl-step--${s.state}`} aria-current={s.state === 'current' ? 'step' : undefined}>
          <span className="tl-step__dot" aria-hidden="true">
            {s.state === 'done' && <Icon name="check" size={14} />}
            {s.state === 'failed' && <Icon name="close" size={14} />}
          </span>
          <span className="tl-step__text">
            <span className="t-label ink block">{s.title}</span>
            <span className="t-caption muted">{s.detail}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Deposit details with a progress timeline. Opened from Activity and from Add Balance → Recent deposits. */
export function DepositModal({ deposit, onClose }: { deposit: Deposit | null; onClose: () => void }) {
  const money = useMoney();
  if (!deposit) return null;
  const d = deposit;
  const amount = d.asset === 'usd' ? money(d.amount) : formatCrypto(d.amount, coinMeta(d.asset)?.symbol ?? d.asset.toUpperCase());
  return (
    <Modal open onClose={onClose} title="Deposit details" size="sm" footer={<Button block onClick={onClose}>Done</Button>}>
      <div className="stack-20">
        <div className="receipt__head">
          <p className="t-caption muted">{METHOD_LABEL[d.method]}</p>
          <p className="receipt__amount">{amount}</p>
          {d.asset !== 'usd' && d.usdValue > 0 && <p className="t-caption muted">≈ {money(d.usdValue)}</p>}
        </div>
        <DepositProgress steps={depositSteps(d, amount)} />
        {(d.network || d.reference) && (
          <dl className="quote">
            {d.network && (
              <div>
                <dt>Network</dt>
                <dd>{d.network}</dd>
              </div>
            )}
            {d.reference && (
              <div>
                <dt>{d.method === 'card' ? 'Reference' : 'Transaction'}</dt>
                <dd>
                  <span className="ref">
                    <code>{shortAddress(d.reference, 8, 4)}</code>
                    <CopyButton value={d.reference} label="Copy reference" what="Reference copied" />
                  </span>
                </dd>
              </div>
            )}
          </dl>
        )}
      </div>
    </Modal>
  );
}
