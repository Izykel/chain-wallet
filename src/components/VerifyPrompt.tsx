import { useNavigate } from 'react-router-dom';
import type { KycStatus } from '../types';
import { Button } from './Button';
import { Icon } from './Icon';

/** Shown wherever an action requires a verified identity. */
export function VerifyPrompt({ kyc, action = 'withdraw' }: { kyc: KycStatus; action?: string }) {
  const navigate = useNavigate();
  const pending = kyc === 'pending';
  return (
    <div className={`callout ${pending ? 'callout--warning' : 'callout--info'}`}>
      <Icon name={pending ? 'clock' : 'shield'} size={24} />
      <div className="callout__body">
        <p className="t-label ink">{pending ? 'Verification under review' : kyc === 'rejected' ? 'Verification was rejected' : 'Verify your identity first'}</p>
        <p className="t-caption muted">
          {pending
            ? `We’ll notify you as soon as an admin approves it. You can ${action} after that.`
            : `For your security, you need a verified identity to ${action}. It takes about 2 minutes.`}
        </p>
        {!pending && (
          <Button size="sm" onClick={() => navigate('/verify')} className="mt-12">
            {kyc === 'rejected' ? 'Resubmit verification' : 'Start verification'}
          </Button>
        )}
      </div>
    </div>
  );
}
