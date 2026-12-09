import { useMemo, useState } from 'react';
import { Button } from '../components/Button';
import { Segmented, SelectField, TextField } from '../components/Field';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { VerifyPrompt } from '../components/VerifyPrompt';
import { requestWithdrawal } from '../lib/actions';
import { SUPPORTED_COINS, coinMeta } from '../lib/coins';
import { formatCrypto, parseAmount, shortAddress, timeAgo } from '../lib/format';
import { isPlausibleAddress } from '../lib/hotWallet';
import { needsVerification } from '../lib/config';
import { useAction } from '../hooks/useAction';
import { useAppState, useUser } from '../hooks/useAppState';
import { useMoney } from '../hooks/useMoney';
import { usePrices } from '../hooks/usePrices';

type Kind = 'bank' | 'crypto';

export default function Withdraw() {
  const user = useUser();
  const { withdrawals, settings } = useAppState();
  const { prices } = usePrices();
  const money = useMoney();
  const { run, pending } = useAction();
  const [kind, setKind] = useState<Kind>('bank');
  const owned = SUPPORTED_COINS.filter((c) => (user.holdings[c.id] ?? 0) > 0);
  const [coin, setCoin] = useState(owned[0]?.id ?? 'bitcoin');
  const [amountStr, setAmountStr] = useState('');
  const [bank, setBank] = useState({ bankName: '', accountName: user.name, accountNumber: '' });
  const [address, setAddress] = useState('');
  const [touched, setTouched] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const mine = withdrawals.filter((w) => w.userId === user.id).slice(0, 6);
  const asset = kind === 'bank' ? 'usd' : coin;
  const meta = coinMeta(coin);
  const balance = kind === 'bank' ? user.usd : user.holdings[coin] ?? 0;
  const amount = parseAmount(amountStr);
  const usd = kind === 'bank' ? amount || 0 : (amount || 0) * (prices[coin] ?? 0);
  // Only withdrawals worth more than $4,999 need a verified identity.
  const mustVerify = needsVerification(user.kyc, usd);

  const errors = useMemo(() => {
    const e: Record<string, string | undefined> = {};
    if (!amountStr) e.amount = 'Enter an amount.';
    else if (!(amount > 0)) e.amount = 'Enter a valid amount.';
    else if (amount > balance + 1e-9) e.amount = 'Amount exceeds your available balance.';
    else if (usd < settings.minWithdrawalUsd) e.amount = `Minimum withdrawal is ${money(settings.minWithdrawalUsd)}.`;
    if (kind === 'bank') {
      if (!bank.bankName.trim()) e.bankName = 'Enter your bank name.';
      if (bank.accountName.trim().length < 2) e.accountName = 'Enter the account holder name.';
      if (!/^\d{6,18}$/.test(bank.accountNumber.replace(/\s/g, ''))) e.accountNumber = 'Enter a valid account number (6–18 digits).';
    } else if (!isPlausibleAddress(coin, address)) e.address = `Enter a valid ${meta?.network} address.`;
    return e;
  }, [amountStr, amount, balance, usd, settings.minWithdrawalUsd, kind, bank, coin, address, meta?.network, money]);
  const hasErrors = Object.values(errors).some(Boolean);

  const destination = kind === 'bank' ? `${bank.bankName.trim()} •••• ${bank.accountNumber.replace(/\s/g, '').slice(-4)} (${bank.accountName.trim()})` : address.trim();

  const review = () => {
    setTouched(true);
    if (!hasErrors && !mustVerify) setConfirm(true);
  };

  const submit = async () => {
    const r = await run('withdraw', () => requestWithdrawal(user.id, { asset, amount, usdValue: usd, destination, kind, network: kind === 'crypto' ? meta?.network : undefined }));
    if (r.ok) {
      setConfirm(false);
      setTouched(false);
      setAmountStr('');
      setAddress('');
    }
  };

  return (
    <div>
      <PageHeader title="Withdraw" subtitle="Move money out to your bank or an external wallet." back />
      <div className="grid-2">
        <section className="panel">
          {user.status === 'suspended' ? (
            <p className="t-body muted">Withdrawals are disabled while your account is suspended.</p>
          ) : confirm ? (
            <div className="stack-16">
              <h2 className="t-section">Review withdrawal</h2>
              <dl className="quote">
                <div>
                  <dt>Amount</dt>
                  <dd className="t-label ink">{kind === 'bank' ? money(amount) : formatCrypto(amount, meta!.symbol)}</dd>
                </div>
                {kind === 'crypto' && (
                  <div>
                    <dt>Value</dt>
                    <dd>≈ {money(usd)}</dd>
                  </div>
                )}
                <div>
                  <dt>To</dt>
                  <dd className="break">{kind === 'bank' ? destination : shortAddress(destination, 10, 8)}</dd>
                </div>
                {kind === 'crypto' && (
                  <div>
                    <dt>Network</dt>
                    <dd>{meta?.network}</dd>
                  </div>
                )}
                <div>
                  <dt>Processing</dt>
                  <dd>Admin approval, then payout</dd>
                </div>
              </dl>
              <div className="callout callout--info">
                <Icon name="info" size={20} />
                <p className="t-caption">Funds are held from your balance while we review. If the request is rejected they return to your wallet automatically.</p>
              </div>
              <div className="row-gap">
                <Button variant="secondary" onClick={() => setConfirm(false)}>
                  Edit
                </Button>
                <Button onClick={submit} loading={pending === 'withdraw'}>
                  Confirm withdrawal
                </Button>
              </div>
            </div>
          ) : (
            <form className="stack-16" onSubmit={(e) => { e.preventDefault(); review(); }}>
              <Segmented
                label="Withdrawal type"
                value={kind}
                onChange={(k) => { setKind(k); setTouched(false); setAmountStr(''); }}
                options={[
                  { value: 'bank', label: 'To bank (USD)' },
                  { value: 'crypto', label: 'To crypto wallet' },
                ]}
              />
              {kind === 'crypto' &&
                (owned.length ? (
                  <SelectField label="Asset" value={coin} onChange={(e) => setCoin(e.target.value)}>
                    {owned.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {formatCrypto(user.holdings[c.id], c.symbol)}
                      </option>
                    ))}
                  </SelectField>
                ) : (
                  <p className="t-body muted">You don’t hold any crypto to withdraw.</p>
                ))}
              <TextField
                label={`Amount (${kind === 'bank' ? 'USD' : meta?.symbol})`}
                inputMode="decimal"
                placeholder="0.00"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                error={touched ? errors.amount : undefined}
                hint={`Available ${kind === 'bank' ? money(balance) : formatCrypto(balance, meta?.symbol ?? '')}${kind === 'crypto' && amount > 0 ? ` · ≈ ${money(usd)}` : ''}`}
                trailing={
                  <button type="button" className="chip-btn" onClick={() => setAmountStr(String(balance))}>
                    Max
                  </button>
                }
              />
              {mustVerify && <VerifyPrompt kyc={user.kyc} action="withdraw more than $4,999" />}
              {kind === 'bank' ? (
                <>
                  <TextField label="Bank name" value={bank.bankName} onChange={(e) => setBank({ ...bank, bankName: e.target.value })} error={touched ? errors.bankName : undefined} autoComplete="off" />
                  <TextField label="Account holder" value={bank.accountName} onChange={(e) => setBank({ ...bank, accountName: e.target.value })} error={touched ? errors.accountName : undefined} autoComplete="name" />
                  <TextField label="Account number" inputMode="numeric" value={bank.accountNumber} onChange={(e) => setBank({ ...bank, accountNumber: e.target.value })} error={touched ? errors.accountNumber : undefined} autoComplete="off" />
                </>
              ) : (
                <TextField label="Destination address" value={address} onChange={(e) => setAddress(e.target.value)} spellCheck={false} autoComplete="off" hint={`Network: ${meta?.network}`} error={touched ? errors.address : undefined} />
              )}
              <Button type="submit" block size="lg" disabled={(kind === 'crypto' && !owned.length) || mustVerify}>
                Review withdrawal
              </Button>
            </form>
          )}
        </section>

        <section aria-labelledby="wd-h">
          <h2 id="wd-h" className="t-section mb-12">
            Withdrawal requests
          </h2>
          {mine.length === 0 ? (
            <p className="t-body muted">No withdrawals yet.</p>
          ) : (
            <ul className="list-card">
              {mine.map((w) => (
                <li key={w.id} className="kv kv--row">
                  <span>
                    <span className="t-label ink block">{w.asset === 'usd' ? money(w.amount) : formatCrypto(w.amount, coinMeta(w.asset)?.symbol ?? '')}</span>
                    <span className="t-caption muted">
                      {w.kind === 'bank' ? w.destination : shortAddress(w.destination)} · {timeAgo(w.createdAt)}
                    </span>
                  </span>
                  <StatusBadge status={w.status} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
