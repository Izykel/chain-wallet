import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '../components/Button';
import { CopyButton } from '../components/CopyButton';
import { SelectField, TextField } from '../components/Field';
import { Icon, type IconName } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { DepositModal } from '../components/DepositModal';
import { connectWallet, requestDeposit } from '../lib/actions';
import { DEPOSIT_COINS, coinMeta, isDepositCoin } from '../lib/coins';
import { ENDPOINTS, LIMITS } from '../lib/config';
import { formatCrypto, parseAmount, shortAddress, timeAgo, uid, usdLabel } from '../lib/format';
import { depositAddress } from '../lib/hotWallet';
import { chainName, connectInjectedWallet, getChainId, hasInjectedWallet, sendNative, walletErrorMessage } from '../lib/web3';
import { useAction } from '../hooks/useAction';
import { useAppState, useUser } from '../hooks/useAppState';
import { useMoney } from '../hooks/useMoney';
import { usePrices } from '../hooks/usePrices';
import { useToast } from '../hooks/useToast';
import { REMOTE } from '../lib/supabase';

type Method = 'card' | 'crypto' | 'wallet';

// Bank card stays listed (last) but can't be chosen until a card processor is connected.
// To turn it back on: set `available: true` and restore its body text.
const METHODS: { id: Method; title: string; body: string; icon: IconName; available: boolean }[] = [
  { id: 'crypto', title: 'Deposit crypto', body: 'Transfer from an exchange or wallet', icon: 'coin', available: true },
  { id: 'wallet', title: 'Connect wallet', body: 'MetaMask, Coinbase Wallet & more', icon: 'link', available: true },
  { id: 'card', title: 'Bank card', body: 'Actively being developed', icon: 'creditCard', available: false },
];
const DEFAULT_METHOD: Method = 'crypto';

export default function AddBalance() {
  const user = useUser();
  const { deposits } = useAppState();
  const [params, setParams] = useSearchParams();
  const initial = params.get('method');
  const [method, setMethod] = useState<Method>(METHODS.find((m) => m.id === initial && m.available)?.id ?? DEFAULT_METHOD);
  const mine = deposits.filter((d) => d.userId === user.id).slice(0, 5);
  const [detailId, setDetailId] = useState<string | null>(null);
  const money = useMoney();

  const choose = (m: Method) => {
    setMethod(m);
    setParams({ method: m }, { replace: true });
  };

  return (
    <div>
      <PageHeader title="Add Balance" subtitle="Choose how you’d like to fund your wallet." back />

      <div className="callout callout--info mb-20">
        <Icon name="info" size={20} />
        <p className="t-caption">
          Every deposit is reviewed by our team and credited to your balance once approved, usually within a few hours.
        </p>
      </div>

      <div className="grid-2">
        <div>
          <div className="method-list" role="radiogroup" aria-label="Deposit method">
            {METHODS.map((m) => (
              <button
                key={m.id}
                role="radio"
                aria-checked={method === m.id}
                disabled={!m.available}
                className={`method ${method === m.id ? 'is-active' : ''}`}
                onClick={() => choose(m.id)}
              >
                <span className="method__icon">
                  <Icon name={m.icon} size={24} />
                </span>
                <span className="method__text">
                  <span className="t-label ink">{m.title}</span>
                  <span className="t-caption muted">{m.body}</span>
                </span>
                <span className="method__radio" aria-hidden />
              </button>
            ))}
          </div>

          {mine.length > 0 && (
            <section className="mt-28" aria-labelledby="dep-h">
              <h2 id="dep-h" className="t-section mb-12">
                Recent deposits
              </h2>
              <ul className="list-card">
                {mine.map((d) => (
                  <li key={d.id} className="kv kv--row activity__row--link">
                    <button type="button" className="activity__hit" aria-label={`${d.status === 'pending' ? 'Track' : 'View'} deposit`} onClick={() => setDetailId(d.id)} />
                    <span>
                      <span className="t-label ink block">{d.asset === 'usd' ? money(d.amount) : formatCrypto(d.amount, coinMeta(d.asset)?.symbol ?? '')}</span>
                      <span className="t-caption muted">
                        {d.method === 'card' ? 'Bank card' : d.method === 'wallet' ? 'Connected wallet' : d.method === 'admin' ? 'Added by Chain Wallet' : 'Crypto transfer'} · {timeAgo(d.createdAt)}
                      </span>
                    </span>
                    <StatusBadge status={d.status} />
                  </li>
                ))}
              </ul>
              <DepositModal deposit={mine.find((d) => d.id === detailId) ?? null} onClose={() => setDetailId(null)} />
            </section>
          )}
        </div>

        <section className="panel" aria-live="polite">
          {method === 'card' && <CardDeposit />}
          {method === 'crypto' && <CryptoDeposit initialCoin={params.get('coin') ?? undefined} />}
          {method === 'wallet' && <WalletDeposit connected={user.connectedWallet} />}
        </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Bank card

function CardDeposit() {
  const user = useUser();
  const { run, pending } = useAction();
  const [amountStr, setAmountStr] = useState('');
  const [touched, setTouched] = useState(false);
  const [checkout, setCheckout] = useState<string | null>(null);
  const amount = parseAmount(amountStr);
  const fee = amount > 0 ? Math.round(amount * LIMITS.cardProcessingFeePct) / 100 : 0;
  const error = !amountStr
    ? 'Enter an amount.'
    : !(amount >= LIMITS.cardDepositMinUsd)
      ? `Minimum is ${usdLabel(LIMITS.cardDepositMinUsd)}.`
      : amount > LIMITS.cardDepositMaxUsd
        ? `Maximum per card deposit is ${usdLabel(LIMITS.cardDepositMaxUsd)}.`
        : undefined;

  const start = () => {
    setTouched(true);
    if (error) return;
    setCheckout(`CHK-${uid().slice(0, 6).toUpperCase()}`);
  };

  const confirm = async () => {
    if (!checkout) return;
    const r = await run('card', () => requestDeposit(user.id, { method: 'card', asset: 'usd', amount, usdValue: amount, reference: checkout }));
    if (r.ok) {
      setCheckout(null);
      setAmountStr('');
      setTouched(false);
    }
  };

  if (checkout) {
    return (
      <div className="stack-16">
        <h2 className="t-section">Secure checkout</h2>
        <div className="checkout">
          <Icon name="lock" size={20} />
          <div>
            <p className="t-label ink">Card payment · {checkout}</p>
            <p className="t-caption muted">Card details are entered on the payment provider’s secure page. Chain Wallet never sees or stores your card number.</p>
          </div>
        </div>
        <dl className="quote">
          <div>
            <dt>Deposit</dt>
            <dd className="t-label ink">${amount.toFixed(2)}</dd>
          </div>
          <div>
            <dt>Processing fee (1.5%)</dt>
            <dd>${fee.toFixed(2)}</dd>
          </div>
          <div>
            <dt>Total charged</dt>
            <dd className="t-label ink">${(amount + fee).toFixed(2)}</dd>
          </div>
        </dl>
        <p className="t-caption muted">
          {REMOTE ? 'We’ll add this to your balance once our team confirms your payment.' : 'Demo mode: no provider is connected, so confirming records a pending deposit for admin approval.'}
        </p>
        <div className="row-gap">
          <Button variant="secondary" onClick={() => setCheckout(null)}>
            Back
          </Button>
          <Button onClick={confirm} loading={pending === 'card'}>
            I’ve completed payment
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form className="stack-16" onSubmit={(e) => { e.preventDefault(); start(); }}>
      <h2 className="t-section">Pay with bank card</h2>
      <TextField label="Amount (USD)" inputMode="decimal" placeholder="100.00" value={amountStr} onChange={(e) => setAmountStr(e.target.value)} error={touched ? error : undefined} hint={`Min ${usdLabel(LIMITS.cardDepositMinUsd)} · Max ${usdLabel(LIMITS.cardDepositMaxUsd)} · ${LIMITS.cardProcessingFeePct}% processing fee`} />
      <div className="quick-amounts" role="group" aria-label="Quick amounts">
        {[50, 100, 250, 500].map((v) => (
          <button key={v} type="button" className="chip-btn chip-btn--outline" onClick={() => setAmountStr(String(v))}>
            ${v}
          </button>
        ))}
      </div>
      <Button type="submit" block size="lg" disabled={user.status === 'suspended'}>
        Continue to secure checkout
      </Button>
    </form>
  );
}

// ---------------------------------------------------------------- Crypto transfer

function CryptoDeposit({ initialCoin }: { initialCoin?: string }) {
  const user = useUser();
  const { prices } = usePrices();
  const money = useMoney();
  const { run, pending } = useAction();
  const [coin, setCoin] = useState(initialCoin && isDepositCoin(initialCoin) ? initialCoin : 'bitcoin');
  const [amountStr, setAmountStr] = useState('');
  const [txHash, setTxHash] = useState('');
  const [touched, setTouched] = useState(false);
  const meta = coinMeta(coin)!;
  const address = depositAddress(coin);
  const amount = parseAmount(amountStr);
  const usd = (amount || 0) * (prices[coin] ?? 0);
  const errors = useMemo(
    () => ({
      amount: !amountStr ? 'Enter the amount you sent.' : !(amount > 0) ? 'Enter a valid amount.' : undefined,
      tx: txHash.trim().length < 10 ? 'Paste the transaction hash/ID so we can find it on-chain.' : undefined,
    }),
    [amountStr, amount, txHash],
  );

  const submit = async () => {
    setTouched(true);
    if (errors.amount || errors.tx) return;
    const r = await run('crypto', () => requestDeposit(user.id, { method: 'crypto', asset: coin, amount, usdValue: usd, reference: txHash.trim(), network: meta.network }));
    if (r.ok) {
      setAmountStr('');
      setTxHash('');
      setTouched(false);
    }
  };

  return (
    <form className="stack-16" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <h2 className="t-section">Deposit crypto</h2>
      <SelectField label="Asset" value={coin} onChange={(e) => setCoin(e.target.value)}>
        {DEPOSIT_COINS.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name} ({c.symbol})
          </option>
        ))}
      </SelectField>
      <div className="address-box">
        <p className="t-caption muted">
          Step 1 · Send {meta.symbol} on <strong>{meta.network}</strong> to:
        </p>
        <div className="address-box__row">
          <code className="address-box__value">{address}</code>
          <CopyButton value={address} label="Copy deposit address" what={`${meta.symbol} address copied`} />
        </div>
      </div>
      <p className="t-caption muted">Step 2 · Tell us about the transfer</p>
      <TextField label={`Amount sent (${meta.symbol})`} inputMode="decimal" placeholder="0.00" value={amountStr} onChange={(e) => setAmountStr(e.target.value)} error={touched ? errors.amount : undefined} hint={amount > 0 ? `≈ ${money(usd)}` : undefined} />
      <TextField label="Transaction hash / ID" placeholder="e.g. 0x8f3c… or a1b2…" value={txHash} onChange={(e) => setTxHash(e.target.value)} spellCheck={false} autoComplete="off" error={touched ? errors.tx : undefined} />
      <Button type="submit" block size="lg" loading={pending === 'crypto'} disabled={user.status === 'suspended'}>
        Submit for approval
      </Button>
    </form>
  );
}

// ---------------------------------------------------------------- Connect wallet (EIP-1193)

function WalletDeposit({ connected }: { connected?: string }) {
  const user = useUser();
  const toast = useToast();
  const { prices } = usePrices();
  const money = useMoney();
  const { run, pending } = useAction();
  const [connecting, setConnecting] = useState(false);
  const [sending, setSending] = useState(false);
  const [chain, setChain] = useState<string | null>(null);
  const [amountStr, setAmountStr] = useState('');
  const available = hasInjectedWallet();

  useEffect(() => {
    if (!connected || !available) return;
    getChainId().then(setChain).catch(() => setChain(null));
    const onChain = (id: unknown) => setChain(id as string);
    const onAccounts = (accs: unknown) => {
      const a = (accs as string[])[0];
      connectWallet(user.id, a);
    };
    window.ethereum?.on?.('chainChanged', onChain);
    window.ethereum?.on?.('accountsChanged', onAccounts);
    return () => {
      window.ethereum?.removeListener?.('chainChanged', onChain);
      window.ethereum?.removeListener?.('accountsChanged', onAccounts);
    };
  }, [connected, available, user.id]);

  const connect = async () => {
    setConnecting(true);
    try {
      const addr = await connectInjectedWallet();
      await connectWallet(user.id, addr);
      toast.success(`Connected ${shortAddress(addr)}`);
    } catch (e) {
      toast.error(walletErrorMessage(e));
    } finally {
      setConnecting(false);
    }
  };

  const isBsc = chain === '0x38';
  const asset = isBsc ? 'binancecoin' : 'ethereum';
  const symbol = isBsc ? 'BNB' : 'ETH';
  const hotWallet = depositAddress(asset);
  const amount = parseAmount(amountStr);
  const usd = (amount || 0) * (prices[asset] ?? 0);

  const send = async () => {
    if (!connected) return;
    if (!(amount > 0)) return toast.error('Enter an amount greater than zero.');
    setSending(true);
    try {
      const hash = await sendNative(connected, hotWallet, amount);
      const r = await run('wallet', () => requestDeposit(user.id, { method: 'wallet', asset, amount, usdValue: usd, reference: hash, network: chain ? chainName(chain) : undefined }));
      if (r.ok) setAmountStr('');
      else toast.error(`Your transfer went through, but we couldn’t record it. Contact support with this transaction hash: ${hash}`);
    } catch (e) {
      toast.error(walletErrorMessage(e));
    } finally {
      setSending(false);
    }
  };

  if (!available) {
    return (
      <div className="stack-16">
        <h2 className="t-section">Connect wallet</h2>
        <div className="callout callout--warning">
          <Icon name="alert" size={20} />
          <p className="t-caption">No browser wallet detected. Install MetaMask, Coinbase Wallet or Rabby, then reload this page. On mobile, open Chain Wallet inside your wallet app’s browser.</p>
        </div>
        <a className="btn btn--secondary btn--md btn--block" href={ENDPOINTS.metamaskDownload} target="_blank" rel="noreferrer noopener">
          <Icon name="external" size={18} />
          <span>Get MetaMask</span>
        </a>
      </div>
    );
  }

  return (
    <div className="stack-16">
      <h2 className="t-section">Connect wallet</h2>
      {!connected ? (
        <>
          <p className="t-body muted">Connect an EVM wallet to deposit ETH or BNB directly. You’ll approve the transfer in your wallet.</p>
          <Button block size="lg" onClick={connect} loading={connecting} icon={<Icon name="link" size={18} />}>
            Connect browser wallet
          </Button>
        </>
      ) : (
        <>
          <div className="kv kv--box">
            <span>
              <span className="t-caption muted block">Connected</span>
              <code className="t-label ink">{shortAddress(connected, 8, 6)}</code>
            </span>
            <span className="t-caption muted">{chain ? chainName(chain) : '…'}</span>
          </div>
          <TextField label={`Amount (${symbol})`} inputMode="decimal" placeholder="0.00" value={amountStr} onChange={(e) => setAmountStr(e.target.value)} hint={amount > 0 ? `≈ ${money(usd)} → Chain Wallet hot wallet ${shortAddress(hotWallet)}` : `Sent to ${shortAddress(hotWallet)}`} />
          <Button block size="lg" onClick={send} loading={sending || pending === 'wallet'} disabled={user.status === 'suspended'}>
            Deposit {amount > 0 ? `${amount} ${symbol}` : symbol}
          </Button>
          <Button variant="ghost" onClick={() => run('disc', () => connectWallet(user.id, undefined))}>
            Disconnect
          </Button>
        </>
      )}
    </div>
  );
}
