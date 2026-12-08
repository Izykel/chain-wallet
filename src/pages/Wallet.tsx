import { useState } from 'react';
import { useHideBalance, MASK } from '../hooks/useHideBalance';
import { Link } from 'react-router-dom';
import { ActionCircles } from '../components/ActionTiles';
import { ActivityList } from '../components/ActivityList';
import { AssetRow } from '../components/AssetRow';
import { BalanceCard } from '../components/BalanceCard';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { PageHeader } from '../components/PageHeader';
import { ReceiveModal } from '../components/ReceiveModal';
import { SendModal } from '../components/SendModal';
import { SwapModal } from '../components/SwapModal';
import { useAppState, useUser } from '../hooks/useAppState';
import { useMoney } from '../hooks/useMoney';
import { usePortfolio } from '../hooks/usePortfolio';
import { usePrices } from '../hooks/usePrices';
import { useToast } from '../hooks/useToast';

type Sheet = 'send' | 'receive' | 'swap' | null;

export default function Wallet() {
  const user = useUser();
  const { transactions } = useAppState();
  const money = useMoney();
  const toast = useToast();
  const { status } = usePrices();
  const { holdings, total, cash, cryptoValue, stockValue } = usePortfolio(user);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [sendCoin, setSendCoin] = useState<string | undefined>();
  const suspended = user.status === 'suspended';

  const open = (s: Sheet, coin?: string) => {
    if (suspended) return toast.error('Your account is suspended. Money movement is disabled.');
    setSendCoin(coin);
    setSheet(s);
  };

  const hidden = useHideBalance();
  const hide = (v: string) => (hidden ? MASK : v);
  return (
    <div>
      <PageHeader title="Wallet" subtitle="Your balance. Your next move." />
      <div className="grid-2">
        <div className="stack-20">
          <BalanceCard total={money(total)} currency={user.prefs.currency} loading={status === 'loading'} />
          <ActionCircles
            label="Transfer"
            items={[
              { key: 'send', label: 'Send', icon: 'send', onClick: () => open('send') },
              { key: 'receive', label: 'Receive', icon: 'receive', onClick: () => open('receive') },
              { key: 'swap', label: 'Swap', icon: 'swap', onClick: () => open('swap') },
            ]}
          />
          <div className="summary-card">
            <div>
              <p className="t-caption muted">Cash balance</p>
              <p className="t-label ink">{hide(money(cash))}</p>
            </div>
            <div>
              <p className="t-caption muted">Crypto</p>
              <p className="t-label ink">{hide(money(cryptoValue))}</p>
            </div>
            <div>
              <p className="t-caption muted">Stocks</p>
              <p className="t-label ink">{hide(money(stockValue))}</p>
            </div>
          </div>
        </div>

        <div>
          <section aria-labelledby="w-assets">
            <div className="section-head">
              <h2 id="w-assets" className="t-section">
                My Assets
              </h2>
              <span className="t-body muted">
                {holdings.length} {holdings.length === 1 ? 'asset' : 'assets'}
              </span>
            </div>
            {holdings.length ? (
              <div className="list-card">
                {holdings.map((h) => (
                  <AssetRow key={h.market.id} market={h.market} amount={h.amount} value={hide(money(h.value))} sub={hidden ? `${MASK} ${h.market.symbol}` : undefined} onClick={() => open('send', h.market.id)} />
                ))}
              </div>
            ) : (
              <EmptyState icon="coin" title="No crypto yet" body="Swap from your cash balance or deposit crypto." action={<Button size="sm" onClick={() => open('swap')}>Swap now</Button>} />
            )}
          </section>
          <section aria-labelledby="w-activity" className="mt-28">
            <div className="section-head">
              <h2 id="w-activity" className="t-section">
                Recent activity
              </h2>
              <Link to="/activity" className="link-btn">
                View all
              </Link>
            </div>
            <ActivityList items={transactions.filter((t) => t.userId === user.id)} limit={5} />
          </section>
        </div>
      </div>
      <SendModal open={sheet === 'send'} onClose={() => setSheet(null)} user={user} initialCoin={sendCoin} />
      <ReceiveModal open={sheet === 'receive'} onClose={() => setSheet(null)} />
      <SwapModal open={sheet === 'swap'} onClose={() => setSheet(null)} user={user} />
    </div>
  );
}
