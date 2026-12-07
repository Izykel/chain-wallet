import { useEffect, useMemo, useState } from 'react';
import { requestWithdrawal } from '../lib/actions';
import { SUPPORTED_COINS, coinMeta } from '../lib/coins';
import { formatCrypto, parseAmount } from '../lib/format';
import { isPlausibleAddress } from '../lib/hotWallet';
import { useAction } from '../hooks/useAction';
import { useMoney } from '../hooks/useMoney';
import { usePrices } from '../hooks/usePrices';
import type { User } from '../types';
import { Button } from './Button';
import { SelectField, TextField } from './Field';
import { Modal } from './Modal';
import { VerifyPrompt } from './VerifyPrompt';

export function SendModal({ open, onClose, user, initialCoin }: { open: boolean; onClose: () => void; user: User; initialCoin?: string }) {
  const owned = SUPPORTED_COINS.filter((c) => (user.holdings[c.id] ?? 0) > 0);
  const [coin, setCoin] = useState(initialCoin ?? owned[0]?.id ?? 'bitcoin');
  const [address, setAddress] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [touched, setTouched] = useState(false);
  const { prices } = usePrices();
  const money = useMoney();
  const { run, pending } = useAction();

  useEffect(() => {
    if (open) {
      setCoin(initialCoin ?? owned[0]?.id ?? 'bitcoin');
      setAddress('');
      setAmountStr('');
      setTouched(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const meta = coinMeta(coin)!;
  const balance = user.holdings[coin] ?? 0;
  const amount = parseAmount(amountStr);
  const usd = (amount || 0) * (prices[coin] ?? 0);
  const errors = useMemo(() => {
    const e: { address?: string; amount?: string } = {};
    if (!address.trim()) e.address = 'Enter the recipient’s address.';
    else if (!isPlausibleAddress(coin, address)) e.address = `That doesn’t look like a valid ${meta.network} address.`;
    if (!amountStr) e.amount = 'Enter an amount.';
    else if (!(amount > 0)) e.amount = 'Enter a valid amount.';
    else if (amount > balance) e.amount = 'Amount exceeds your balance.';
    return e;
  }, [address, amountStr, amount, balance, coin, meta.network]);

  const submit = async () => {
    setTouched(true);
    if (errors.address || errors.amount) return;
    const res = await run('send', () => requestWithdrawal(user.id, { asset: coin, amount, usdValue: usd, destination: address, kind: 'crypto', network: meta.network }));
    if (res.ok) onClose();
  };

  const verified = user.kyc === 'verified';
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Send crypto"
      description="Transfers to external wallets are reviewed by our team before broadcast."
      footer={
        verified && owned.length > 0 ? (
          <Button block size="lg" onClick={submit} loading={pending === 'send'}>
            Review &amp; send {amount > 0 ? formatCrypto(amount, meta.symbol) : ''}
          </Button>
        ) : undefined
      }
    >
      {!verified ? (
        <VerifyPrompt kyc={user.kyc} action="send crypto" />
      ) : owned.length === 0 ? (
        <p className="t-body muted">You don’t hold any crypto yet. Deposit or swap first.</p>
      ) : (
        <form className="stack-16" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <SelectField label="Asset" value={coin} onChange={(e) => setCoin(e.target.value)}>
            {owned.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} — {formatCrypto(user.holdings[c.id], c.symbol)}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Recipient address"
            placeholder={meta.addressKey === 'EVM' ? '0x…' : 'Paste address'}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            hint={`Network: ${meta.network}`}
            error={touched ? errors.address : undefined}
          />
          <TextField
            label="Amount"
            inputMode="decimal"
            placeholder="0.00"
            value={amountStr}
            onChange={(e) => setAmountStr(e.target.value)}
            trailing={
              <button type="button" className="chip-btn" onClick={() => setAmountStr(String(balance))}>
                Max
              </button>
            }
            hint={`≈ ${money(usd)} · Available ${formatCrypto(balance, meta.symbol)}`}
            error={touched ? errors.amount : undefined}
          />
          <button type="submit" hidden />
        </form>
      )}
    </Modal>
  );
}
