import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '../components/Button';
import { CoinIcon } from '../components/CoinIcon';
import { EmptyState } from '../components/EmptyState';
import { Segmented, TextField } from '../components/Field';
import { PageHeader } from '../components/PageHeader';
import { swapAssets } from '../lib/actions';
import { coinMeta } from '../lib/coins';
import { formatCrypto, formatPct, parseAmount, roundUsd, timeAgo } from '../lib/format';
import { useAction } from '../hooks/useAction';
import { useAppState, useUser } from '../hooks/useAppState';
import { useMoney } from '../hooks/useMoney';
import { usePrices } from '../hooks/usePrices';

type Side = 'buy' | 'sell';
const SHARES = [0.25, 0.5, 0.75, 1] as const;

/** One coin: live price, what you hold, and Buy / Sell against your USD cash balance. */
export default function Coin() {
  const { id = '' } = useParams();
  const meta = coinMeta(id);
  const user = useUser();
  const { settings } = useAppState();
  const { markets, status, lastUpdated } = usePrices();
  const money = useMoney();
  const { run, pending } = useAction();
  const [side, setSide] = useState<Side>('buy');
  const [amountStr, setAmountStr] = useState('');
  const [sellAll, setSellAll] = useState(false); // "Max" on Sell sells the exact holding, leaving no dust
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    setAmountStr('');
    setSellAll(false);
    setTouched(false);
  }, [side, id]);

  const market = markets[id];
  if (!meta || !market) {
    return (
      <div>
        <PageHeader title="Coin" back="/markets" />
        <EmptyState icon="chart" title="Coin not available" body="This coin isn’t supported in Chain Wallet." />
      </div>
    );
  }

  const price = market.price;
  const priceOk = Number.isFinite(price) && price > 0;
  const held = user.holdings[id] ?? 0;
  const heldUsd = priceOk ? held * price : 0;
  const fee = settings.swapFeePct / 100;
  const maxUsd = side === 'buy' ? user.usd : roundUsd(heldUsd);
  const usd = parseAmount(amountStr);
  const coinAmount = side === 'sell' && sellAll ? held : priceOk && usd > 0 ? usd / price : 0;
  const gross = side === 'buy' ? usd || 0 : coinAmount * (priceOk ? price : 0);
  const receive = side === 'buy' ? (priceOk ? (gross * (1 - fee)) / price : 0) : gross * (1 - fee);
  const tone = market.change24h === null || Math.abs(market.change24h) < 0.005 ? 'flat' : market.change24h > 0 ? 'up' : 'down';

  const error = !priceOk
    ? 'Live price unavailable — try again in a moment.'
    : !amountStr
      ? 'Enter an amount.'
      : !(usd > 0)
        ? 'Enter a valid amount.'
        : side === 'buy' && usd > user.usd + 1e-9
          ? 'Amount is more than your cash balance.'
          : side === 'sell' && !sellAll && coinAmount > held + 1e-9
            ? `You don’t have that much ${meta.symbol}.`
            : undefined;

  const pick = (share: number) => {
    setSellAll(side === 'sell' && share === 1);
    const v = Math.floor(maxUsd * share * 100) / 100;
    setAmountStr(v > 0 ? String(v) : '');
  };

  const submit = async () => {
    setTouched(true);
    if (error) return;
    const res =
      side === 'buy'
        ? await run('trade', () => swapAssets(user.id, 'usd', id, usd, { [id]: price }))
        : await run('trade', () => swapAssets(user.id, id, 'usd', coinAmount, { [id]: price }));
    if (res.ok) {
      setAmountStr('');
      setSellAll(false);
      setTouched(false);
    }
  };

  return (
    <div>
      <PageHeader title={meta.name} subtitle={meta.symbol} back />
      <div className="grid-2">
        <section className="panel coin-hero" aria-label={`${meta.name} price`}>
          <div className="coin-hero__top">
            <CoinIcon coinId={id} image={market.image} size={48} />
            <div>
              <p className="t-caption muted">{meta.name} price</p>
              <p className="coin-hero__price" aria-live="polite">{money(price)}</p>
              <p className={`asset-row__change asset-row__change--${tone}`}>{formatPct(market.change24h)} · 24h</p>
            </div>
          </div>
          <dl className="quote">
            <div>
              <dt>You hold</dt>
              <dd className="t-label ink">{formatCrypto(held, meta.symbol)}</dd>
            </div>
            <div>
              <dt>Value</dt>
              <dd>{money(heldUsd)}</dd>
            </div>
            {market.marketCap ? (
              <div>
                <dt>Market cap</dt>
                <dd>{money(market.marketCap, { compact: true })}</dd>
              </div>
            ) : null}
            {market.volume24h ? (
              <div>
                <dt>24h volume</dt>
                <dd>{money(market.volume24h, { compact: true })}</dd>
              </div>
            ) : null}
          </dl>
          <p className="t-caption muted">
            {status === 'live' ? 'Live price' : status === 'loading' ? 'Connecting to price feed…' : 'Last known price'}
            {lastUpdated && status !== 'loading' ? ` · updated ${timeAgo(lastUpdated)}` : ''}
          </p>
        </section>

        <section className="panel stack-16" aria-label={`Buy or sell ${meta.symbol}`}>
          <Segmented
            label="Trade side"
            value={side}
            onChange={setSide}
            options={[
              { value: 'buy', label: `Buy ${meta.symbol}` },
              { value: 'sell', label: `Sell ${meta.symbol}` },
            ]}
          />
          {side === 'sell' && held <= 0 ? (
            <EmptyState icon="chart" title={`No ${meta.symbol} to sell`} body={`Buy some ${meta.name} first, then you can sell it back to USD here.`} />
          ) : side === 'buy' && user.usd <= 0 ? (
            <div className="stack-16">
              <EmptyState icon="chart" title="No cash balance" body="Add USD to your wallet to buy crypto." />
              <Link to="/add-balance" className="btn btn--primary btn--md btn--block">
                Add balance
              </Link>
            </div>
          ) : (
            <form className="stack-16" onSubmit={(e) => { e.preventDefault(); submit(); }}>
              <TextField
                label={side === 'buy' ? 'Spend (USD)' : 'Sell amount (USD)'}
                inputMode="decimal"
                placeholder="0.00"
                value={amountStr}
                onChange={(e) => { setAmountStr(e.target.value); setSellAll(false); }}
                hint={side === 'buy' ? `Cash balance ${money(user.usd)}` : `Available ${formatCrypto(held, meta.symbol)} ≈ ${money(heldUsd)}`}
                error={touched ? error : undefined}
              />
              <div className="quick-amounts" role="group" aria-label="Quick amounts">
                {SHARES.map((s) => (
                  <button key={s} type="button" className="chip-btn chip-btn--outline" onClick={() => pick(s)}>
                    {s === 1 ? 'Max' : `${s * 100}%`}
                  </button>
                ))}
              </div>
              <dl className="quote">
                <div>
                  <dt>{side === 'buy' ? 'You get' : 'You sell'}</dt>
                  <dd className="t-label ink">{side === 'buy' ? formatCrypto(receive, meta.symbol) : formatCrypto(coinAmount, meta.symbol)}</dd>
                </div>
                {side === 'sell' && (
                  <div>
                    <dt>You receive</dt>
                    <dd className="t-label ink">{money(receive)}</dd>
                  </div>
                )}
                <div>
                  <dt>Price</dt>
                  <dd>1 {meta.symbol} ≈ {money(price)}</dd>
                </div>
                <div>
                  <dt>Fee ({settings.swapFeePct}%)</dt>
                  <dd>{money(gross * fee)}</dd>
                </div>
              </dl>
              <Button type="submit" block size="lg" loading={pending === 'trade'} disabled={user.status === 'suspended' || !priceOk}>
                {side === 'buy' ? `Buy ${meta.symbol}` : `Sell ${meta.symbol}`}
              </Button>
              <p className="t-caption muted">Filled instantly at the live market price. {side === 'buy' ? 'Paid from' : 'Paid into'} your USD cash balance.</p>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
