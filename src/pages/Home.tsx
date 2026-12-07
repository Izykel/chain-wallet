import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ActionCircles } from '../components/ActionTiles';
import { AssetRow } from '../components/AssetRow';
import { Avatar } from '../components/Avatar';
import { BalanceCard } from '../components/BalanceCard';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { NotificationsModal } from '../components/NotificationsModal';
import { ActivityList } from '../components/ActivityList';
import { Segmented } from '../components/Field';
import { StockRow } from '../components/StockRow';
import { SUPPORTED_COINS } from '../lib/coins';
import { greeting, timeAgo } from '../lib/format';
import { useAppState, useUser } from '../hooks/useAppState';
import { useMoney } from '../hooks/useMoney';
import { usePortfolio } from '../hooks/usePortfolio';
import { usePrices } from '../hooks/usePrices';
import { useStocks } from '../hooks/useStocks';
import { useNow } from '../hooks/useNow';

export default function Home() {
  const user = useUser();
  const { notifications, transactions } = useAppState();
  const navigate = useNavigate();
  const money = useMoney();
  const { status, markets, lastUpdated } = usePrices();
  useNow(15_000); // keep the "updated …" label fresh
  const { status: stockStatus, lastUpdated: stocksUpdated } = useStocks();
  const { stockHoldings, total } = usePortfolio(user);
  // Live market prices: coins the user holds first, then the rest of the supported list.
  const cryptoRows = [...SUPPORTED_COINS]
    .sort((a, b) => Number((user.holdings[b.id] ?? 0) > 0) - Number((user.holdings[a.id] ?? 0) > 0))
    .map((c) => markets[c.id])
    .filter(Boolean)
    .slice(0, 5);
  const [notifOpen, setNotifOpen] = useState(false);
  const [assetTab, setAssetTab] = useState<'crypto' | 'stocks'>('crypto');
  const mine = notifications.filter((n) => n.userId === user.id);
  const unread = mine.some((n) => !n.read);

  return (
    <div className="home">
      <header className="greeting">
        <Link to="/profile" aria-label="Open profile">
          <Avatar user={user} size={44} />
        </Link>
        <div className="greeting__text">
          <p className="t-body muted">{greeting()}</p>
          <p className="t-heading">{user.name.split(' ')[0]}</p>
        </div>
        <button className="icon-btn icon-btn--soft icon-btn--lg greeting__bell" onClick={() => setNotifOpen(true)} aria-label={`Notifications${unread ? ' (unread)' : ''}`}>
          <Icon name="bellBlue" size={24} />
          {unread && <span className="dot" aria-hidden />}
        </button>
      </header>

      <div className="grid-2">
        <div className="stack-20">
          <BalanceCard total={money(total)} currency={user.prefs.currency} loading={status === 'loading'} />
          <ActionCircles
            label="Money movement"
            items={[
              { key: 'deposit', label: 'Deposit', icon: 'deposit', onClick: () => navigate('/add-balance') },
              { key: 'withdraw', label: 'Withdraw', icon: 'withdraw', onClick: () => navigate('/withdraw') },
              { key: 'stake', label: 'Stake & earn', icon: 'stake', onClick: () => navigate('/earn') },
            ]}
          />
        </div>

        <section aria-labelledby="assets-h">
          <div className="section-head">
            <h2 id="assets-h" className="t-section">
              Assets
            </h2>
            {assetTab === 'crypto' ? (
              <Link to="/markets" className="link-btn">
                See all
              </Link>
            ) : (
              <span className="t-body muted">
                {stockHoldings.length} {stockHoldings.length === 1 ? 'stock' : 'stocks'}
              </span>
            )}
          </div>
          <div className="assets-tabs">
            <Segmented
              label="Asset type"
              value={assetTab}
              onChange={setAssetTab}
              options={[
                { value: 'crypto', label: 'Crypto' },
                { value: 'stocks', label: 'Stocks' },
              ]}
            />
          </div>
          <div role="tabpanel" aria-label={assetTab === 'crypto' ? 'Crypto' : 'Stocks'}>
            {assetTab === 'crypto' ? (
              <>
                <div className="list-card">
                  {cryptoRows.map((m) => (
                    <AssetRow key={m.id} market={m} amount={(user.holdings[m.id] ?? 0) > 0 ? user.holdings[m.id] : undefined} value={money(m.price)} onClick={() => navigate(`/coin/${m.id}`)} />
                  ))}
                </div>
                <p className="t-caption muted assets-note" aria-live="polite">
                  {status === 'live' ? 'Live prices' : status === 'loading' ? 'Loading live prices…' : 'Prices delayed'}
                  {lastUpdated && status !== 'loading' ? ` · updated ${timeAgo(lastUpdated)}` : ''} · 24h change
                </p>
              </>
            ) : stockHoldings.length ? (
              <>
                <div className="list-card">
                  {stockHoldings.map((h) => (
                    <StockRow key={h.quote.symbol} holding={h} value={money(h.quote.price)} />
                  ))}
                </div>
                <p className="t-caption muted assets-note" aria-live="polite">
                  {stockStatus === 'live'
                    ? `Live prices${stocksUpdated ? ` · updated ${timeAgo(stocksUpdated)}` : ''} · change since last close`
                    : stockStatus === 'loading'
                      ? 'Loading live prices…'
                      : stockStatus === 'delayed'
                        ? 'Prices delayed'
                        : 'Reference prices, not live quotes.'}
                </p>
              </>
            ) : (
              <EmptyState icon="chart" title="No stocks yet" body="Stocks you hold will show up here." />
            )}
          </div>
          <div className="section-head section-head--spaced desktop-only">
            <h2 className="t-section">Recent activity</h2>
            <Link to="/activity" className="link-btn">
              View all
            </Link>
          </div>
          <div className="desktop-only">
            <ActivityList items={transactions.filter((t) => t.userId === user.id)} limit={4} />
          </div>
        </section>
      </div>
      <NotificationsModal open={notifOpen} onClose={() => setNotifOpen(false)} userId={user.id} items={mine} />
    </div>
  );
}
