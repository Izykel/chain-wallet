import { useEffect, useState } from 'react';
import { swapAssets } from '../lib/actions';
import { SUPPORTED_COINS, coinMeta } from '../lib/coins';
import { formatCrypto, parseAmount } from '../lib/format';
import { useAction } from '../hooks/useAction';
import { useAppState } from '../hooks/useAppState';
import { useMoney } from '../hooks/useMoney';
import { usePrices } from '../hooks/usePrices';
import type { User } from '../types';
import { Button } from './Button';
import { SelectField, TextField } from './Field';
import { Icon } from './Icon';
import { Modal } from './Modal';

const label = (id: string) => (id === 'usd' ? 'USD' : coinMeta(id)?.symbol ?? id);

export function SwapModal({ open, onClose, user }: { open: boolean; onClose: () => void; user: User }) {
  const { prices, status } = usePrices();
  const { settings } = useAppState();
  const money = useMoney();
  const { run, pending } = useAction();
  const [from, setFrom] = useState('usd');
  const [to, setTo] = useState('bitcoin');
  const [amountStr, setAmountStr] = useState('');
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (open) {
      setFrom('usd');
      setTo('bitcoin');
      setAmountStr('');
      setTouched(false);
    }
  }, [open]);

  const fromOptions = ['usd', ...SUPPORTED_COINS.filter((c) => (user.holdings[c.id] ?? 0) > 0).map((c) => c.id)];
  const toOptions = ['usd', ...SUPPORTED_COINS.map((c) => c.id)].filter((id) => id !== from);
  const balance = from === 'usd' ? user.usd : user.holdings[from] ?? 0;
  const amount = parseAmount(amountStr);
  const pFrom = from === 'usd' ? 1 : prices[from];
  const pTo = to === 'usd' ? 1 : prices[to];
  const fee = settings.swapFeePct / 100;
  const usd = (amount || 0) * (pFrom || 0);
  const receive = pTo ? (usd * (1 - fee)) / pTo : 0;
  const error = !amountStr ? 'Enter an amount.' : !(amount > 0) ? 'Enter a valid amount.' : amount > balance ? `Insufficient ${label(from)} balance.` : undefined;

  const flip = () => {
    if (to === 'usd' || (user.holdings[to] ?? 0) > 0) {
      setFrom(to);
      setTo(from);
      setAmountStr('');
    }
  };

  const submit = async () => {
    setTouched(true);
    if (error) return;
    const res = await run('swap', () => swapAssets(user.id, from, to, amount, prices));
    if (res.ok) onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Swap"
      description="Instant conversion at the live market price."
      footer={
        <Button block size="lg" onClick={submit} loading={pending === 'swap'} disabled={user.status === 'suspended'}>
          Swap {label(from)} → {label(to)}
        </Button>
      }
    >
      <form className="stack-16" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <SelectField label="From" value={from} onChange={(e) => { setFrom(e.target.value); if (e.target.value === to) setTo(e.target.value === 'usd' ? 'bitcoin' : 'usd'); }}>
          {fromOptions.map((id) => (
            <option key={id} value={id}>
              {id === 'usd' ? `US Dollar · ${money(user.usd)}` : `${coinMeta(id)!.name} · ${formatCrypto(user.holdings[id], label(id))}`}
            </option>
          ))}
        </SelectField>
        <TextField
          label={`Amount (${label(from)})`}
          inputMode="decimal"
          placeholder="0.00"
          value={amountStr}
          onChange={(e) => setAmountStr(e.target.value)}
          trailing={
            <button type="button" className="chip-btn" onClick={() => setAmountStr(String(balance))}>
              Max
            </button>
          }
          hint={`Available ${from === 'usd' ? money(balance) : formatCrypto(balance, label(from))}`}
          error={touched ? error : undefined}
        />
        <div className="swap-flip">
          <button type="button" className="icon-btn icon-btn--soft" onClick={flip} aria-label="Swap direction">
            <Icon name="swap" size={20} className="ink-blue rot-90" />
          </button>
        </div>
        <SelectField label="To" value={to} onChange={(e) => setTo(e.target.value)}>
          {toOptions.map((id) => (
            <option key={id} value={id}>
              {id === 'usd' ? 'US Dollar (USD)' : `${coinMeta(id)!.name} (${label(id)})`}
            </option>
          ))}
        </SelectField>
        <dl className="quote">
          <div>
            <dt>You receive</dt>
            <dd className="t-label ink">{to === 'usd' ? money(receive) : formatCrypto(receive, label(to))}</dd>
          </div>
          <div>
            <dt>Rate</dt>
            <dd>{pFrom && pTo ? `1 ${label(from)} ≈ ${to === 'usd' ? money(pFrom / pTo) : formatCrypto(pFrom / pTo, label(to))}` : '–'}</dd>
          </div>
          <div>
            <dt>Fee ({settings.swapFeePct}%)</dt>
            <dd>{money(usd * fee)}</dd>
          </div>
          <div>
            <dt>Price feed</dt>
            <dd>{status === 'live' ? 'Live' : status === 'loading' ? 'Connecting…' : 'Last known price'}</dd>
          </div>
        </dl>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
