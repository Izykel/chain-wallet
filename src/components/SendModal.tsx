import { useEffect, useMemo, useState } from 'react';
import { lookupRecipient, requestWithdrawal, transferToUser } from '../lib/actions';
import type { RecipientPreview } from '../lib/remote';
import { SUPPORTED_COINS, coinMeta } from '../lib/coins';
import { EMAIL_RE, formatCrypto, parseAmount } from '../lib/format';
import { isPlausibleAddress } from '../lib/hotWallet';
import { useAction } from '../hooks/useAction';
import { useAppState } from '../hooks/useAppState';
import { useMoney } from '../hooks/useMoney';
import { usePrices } from '../hooks/usePrices';
import type { User } from '../types';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { Segmented, SelectField, TextField } from './Field';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { ReceiptModal } from './ReceiptModal';
import { VerifyPrompt } from './VerifyPrompt';

type Mode = 'email' | 'address';

/**
 * Send money two ways:
 * - by email to another Chain Wallet user: USD or crypto, instant, no admin approval;
 * - by wallet address to an external wallet: crypto only, held for admin approval.
 */
export function SendModal({ open, onClose, user, initialCoin }: { open: boolean; onClose: () => void; user: User; initialCoin?: string }) {
  const { transfers = [] } = useAppState(); // also re-renders when the recipient preview's details change
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const owned = SUPPORTED_COINS.filter((c) => (user.holdings[c.id] ?? 0) > 0);
  const [mode, setMode] = useState<Mode>('email');
  const [asset, setAsset] = useState<string>('usd');
  const [recipient, setRecipient] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const { prices } = usePrices();
  const money = useMoney();
  const { run, pending } = useAction();

  useEffect(() => {
    if (open) {
      setMode(initialCoin ? 'address' : 'email');
      setAsset(initialCoin ?? 'usd');
      setRecipient('');
      setAmountStr('');
      setNote('');
      setTouched(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // External wallets only take crypto: switch away from cash when changing to address mode.
  useEffect(() => {
    if (mode === 'address' && asset === 'usd') setAsset(owned[0]?.id ?? 'bitcoin');
    setRecipient('');
    setTouched(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const isUsd = asset === 'usd';
  const meta = isUsd ? undefined : coinMeta(asset);
  const balance = isUsd ? user.usd : user.holdings[asset] ?? 0;
  const amount = parseAmount(amountStr);
  const usd = isUsd ? amount || 0 : (amount || 0) * (prices[asset] ?? 0);
  const label = isUsd ? 'USD' : meta?.symbol ?? '';
  const fmt = (n: number) => (isUsd ? money(n) : formatCrypto(n, label));
  // undefined = still looking the email up, null = no account
  const [match, setMatch] = useState<RecipientPreview | null | undefined>(null);
  useEffect(() => {
    const r = recipient.trim();
    if (mode !== 'email' || !EMAIL_RE.test(r)) return setMatch(null);
    setMatch(undefined);
    let live = true;
    const t = setTimeout(async () => {
      const m = await lookupRecipient(r, user.id);
      if (live) setMatch(m);
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [recipient, mode, user.id]);

  const errors = useMemo(() => {
    const e: { recipient?: string; amount?: string } = {};
    const r = recipient.trim();
    if (mode === 'email') {
      if (!r) e.recipient = 'Enter the recipient’s email.';
      else if (!EMAIL_RE.test(r)) e.recipient = 'Enter a valid email address.';
      else if (match === undefined) e.recipient = 'Looking up that account…';
      else if (!match) e.recipient = 'No Chain Wallet account uses that email.';
      else if (match.self) e.recipient = 'You can’t send money to yourself.';
    } else {
      if (!r) e.recipient = 'Enter the recipient’s address.';
      else if (!isPlausibleAddress(asset, r)) e.recipient = `That doesn’t look like a valid ${meta?.network} address.`;
    }
    if (!amountStr) e.amount = 'Enter an amount.';
    else if (!(amount > 0)) e.amount = 'Enter a valid amount.';
    else if (amount > balance + 1e-9) e.amount = 'Amount exceeds your balance.';
    return e;
  }, [recipient, mode, match, asset, meta?.network, amountStr, amount, balance]);

  const submit = async () => {
    setTouched(true);
    if (errors.recipient || errors.amount) return;
    if (mode === 'email') {
      const res = await run('send', () => transferToUser(user.id, { email: recipient, asset, amount, usdValue: usd, note }));
      if (!res.ok) return;
      if (res.data?.id) setReceiptId(res.data.id);
      onClose();
      return;
    }
    const res = await run('send', () => requestWithdrawal(user.id, { asset, amount, usdValue: usd, destination: recipient, kind: 'crypto', network: meta?.network }));
    if (res.ok) onClose();
  };

  const verified = user.kyc === 'verified';
  const assets = mode === 'email' ? [{ id: 'usd', name: 'Cash', symbol: 'USD' }, ...owned] : owned;
  const nothingToSend = mode === 'address' ? owned.length === 0 : owned.length === 0 && user.usd <= 0;

  return (
    <>
      <ReceiptModal transfer={transfers.find((t) => t.id === receiptId) ?? null} viewerId={user.id} onClose={() => setReceiptId(null)} />
      <Modal
        open={open}
        onClose={onClose}
        title="Send"
        description={mode === 'email' ? 'Send cash or crypto to another Chain Wallet user. It arrives instantly.' : 'Transfers to external wallets are reviewed by our team before broadcast.'}
        footer={
          verified && !nothingToSend ? (
            <Button block size="lg" onClick={submit} loading={pending === 'send'}>
              {mode === 'email' ? 'Send now' : 'Review & send'} {amount > 0 ? fmt(amount) : ''}
            </Button>
          ) : undefined
        }
      >
        {!verified ? (
          <VerifyPrompt kyc={user.kyc} action="send money" />
        ) : (
          <form className="stack-16" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <Segmented<Mode>
              label="Send to"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'email', label: 'Email (in app)' },
                { value: 'address', label: 'Wallet address' },
              ]}
            />
            {nothingToSend ? (
              <p className="t-body muted">{mode === 'address' ? 'You don’t hold any crypto yet. Deposit or swap first.' : 'Your wallet is empty. Add balance first.'}</p>
            ) : (
              <>
                <SelectField label="Asset" value={asset} onChange={(e) => setAsset(e.target.value)}>
                  {assets.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id === 'usd' ? `Cash (USD) · ${money(user.usd)}` : `${c.name} · ${formatCrypto(user.holdings[c.id], c.symbol)}`}
                    </option>
                  ))}
                </SelectField>
                {mode === 'email' ? (
                  <TextField
                    label="Recipient email"
                    type="email"
                    placeholder="friend@example.com"
                    value={recipient}
                    onChange={(e) => setRecipient(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    error={touched ? errors.recipient : undefined}
                  />
                ) : (
                  <TextField
                    label="Recipient address"
                    placeholder={meta?.addressKey === 'EVM' ? '0x…' : 'Paste address'}
                    value={recipient}
                    onChange={(e) => setRecipient(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    hint={`Network: ${meta?.network}`}
                    error={touched ? errors.recipient : undefined}
                  />
                )}
                {match && !match.self && (
                  <div className="recipient" aria-live="polite">
                    <Avatar user={match} size={36} />
                    <div className="recipient__text">
                      <p className="t-label ink">{match.name}</p>
                      <p className="t-caption muted">{match.active ? 'Chain Wallet user · arrives instantly' : 'This account can’t receive money right now'}</p>
                    </div>
                    <Icon name="check" size={20} />
                  </div>
                )}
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
                  hint={isUsd ? `Available ${money(balance)}` : `≈ ${money(usd)} · Available ${formatCrypto(balance, label)}`}
                  error={touched ? errors.amount : undefined}
                />
                {mode === 'email' && (
                  <TextField label="Note (optional)" placeholder="What’s it for?" value={note} maxLength={80} onChange={(e) => setNote(e.target.value)} />
                )}
                <p className="t-caption muted send-note">
                  <Icon name={mode === 'email' ? 'info' : 'clock'} size={16} />
                  {mode === 'email' ? 'In-app transfers are instant and free. Check the name before you send: they can’t be reversed.' : 'Funds are held until our team approves the transfer.'}
                </p>
              </>
            )}
            <button type="submit" hidden />
          </form>
        )}
      </Modal>
    </>
  );
}
