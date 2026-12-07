import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AssetRow } from '../components/AssetRow';
import { Button } from '../components/Button';
import { PageHeader } from '../components/PageHeader';
import { Spinner } from '../components/Spinner';
import { Segmented } from '../components/Field';
import { SUPPORTED_COINS } from '../lib/coins';
import { fetchMarkets } from '../lib/prices';
import { timeAgo } from '../lib/format';
import { useMoney } from '../hooks/useMoney';
import { usePrices } from '../hooks/usePrices';
import type { CoinMarket } from '../types';

export default function Markets() {
  const { markets, status, lastUpdated, refresh } = usePrices();
  const money = useMoney();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'supported' | 'top'>('supported');
  const [top, setTop] = useState<CoinMarket[] | null>(null);
  const [topError, setTopError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (tab !== 'top' || top) return;
    const ctrl = new AbortController();
    fetchMarkets({ perPage: 50, signal: ctrl.signal })
      .then(setTop)
      .catch((e) => e.name !== 'AbortError' && setTopError(true));
    return () => ctrl.abort();
  }, [tab, top]);

  const list = tab === 'supported' ? SUPPORTED_COINS.map((c) => markets[c.id]).filter(Boolean) : top ?? [];

  return (
    <div>
      <PageHeader
        title="Markets"
        subtitle={status === 'live' ? `Live prices · updated ${lastUpdated ? timeAgo(lastUpdated) : 'now'}` : status === 'loading' ? 'Connecting to price feed…' : 'Showing last known prices'}
        back
        actions={
          <Button size="sm" variant="secondary" loading={refreshing} onClick={async () => { setRefreshing(true); await refresh(); setRefreshing(false); }}>
            Refresh
          </Button>
        }
      />
      <Segmented
        label="Market list"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'supported', label: `In Chain Wallet (${SUPPORTED_COINS.length})` },
          { value: 'top', label: 'Top 50' },
        ]}
      />
      <div className="mt-16">
        {tab === 'top' && !top && !topError ? (
          <div className="page-loader">
            <Spinner size={28} label="Loading markets" />
          </div>
        ) : tab === 'top' && topError ? (
          <p className="t-body muted">Couldn’t load the market list. Check your connection and try again.</p>
        ) : (
          <div className="list-card market-grid">
            {list.map((m) => (
              <AssetRow key={m.id} market={m} value={money(m.price)} onClick={tab === 'supported' ? () => navigate(`/coin/${m.id}`) : undefined} />
            ))}
          </div>
        )}
      </div>
      <p className="t-caption muted mt-16">Market data by CoinGecko · live ticks via Coinbase Exchange.</p>
    </div>
  );
}
