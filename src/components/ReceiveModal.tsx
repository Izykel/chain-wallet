import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DEPOSIT_COINS, coinMeta } from '../lib/coins';
import { depositAddress } from '../lib/hotWallet';
import { useUser } from '../hooks/useAppState';
import { Button } from './Button';
import { CopyButton } from './CopyButton';
import { SelectField } from './Field';
import { Icon } from './Icon';
import { Modal } from './Modal';

export function ReceiveModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [coin, setCoin] = useState('bitcoin');
  const navigate = useNavigate();
  const user = useUser();
  useEffect(() => {
    if (open) setCoin('bitcoin');
  }, [open]);
  const meta = coinMeta(coin)!;
  const address = depositAddress(coin);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Receive crypto"
      description="Share this address to receive funds into your Chain Wallet."
      footer={
        <Button block size="lg" onClick={() => { onClose(); navigate(`/add-balance?method=crypto&coin=${coin}`); }}>
          I’ve sent funds — notify Chain Wallet
        </Button>
      }
    >
      <div className="stack-16">
        <SelectField label="Asset" value={coin} onChange={(e) => setCoin(e.target.value)}>
          {DEPOSIT_COINS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.symbol})
            </option>
          ))}
        </SelectField>
        <div className="address-box">
          <p className="t-caption muted">Your {meta.symbol} deposit address · {meta.network}</p>
          <div className="address-box__row">
            <code className="address-box__value">{address}</code>
            <CopyButton value={address} label="Copy address" what={`${meta.symbol} address copied`} />
          </div>
        </div>
        <div className="callout callout--warning">
          <Icon name="alert" size={20} />
          <p className="t-caption">
            Send only <strong>{meta.symbol}</strong> on the <strong>{meta.network}</strong> network. Deposits are credited after confirmation and admin approval.
          </p>
        </div>
        <div className="address-box">
          <p className="t-caption muted">From another Chain Wallet user? They can send cash or crypto to your email. It arrives instantly.</p>
          <div className="address-box__row">
            <code className="address-box__value">{user.email}</code>
            <CopyButton value={user.email} label="Copy email" what="Email copied" />
          </div>
        </div>
      </div>
    </Modal>
  );
}
