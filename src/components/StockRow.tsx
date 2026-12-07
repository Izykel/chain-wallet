import { useState } from 'react';
import type { StockHolding } from '../hooks/usePortfolio';
import { AssetRow } from './AssetRow';

/** Company logo when the quote API provides one, otherwise the ticker in the design's soft tile. */
export function StockIcon({ symbol, logo, size = 40 }: { symbol: string; logo?: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const showImg = !!logo && !failed;
  return (
    <span className="coin coin--soft coin--stock" style={{ width: size, height: size, fontSize: size * (symbol.length > 4 ? 0.24 : 0.28) }} aria-hidden>
      {/* The ticker shows until the logo has loaded (or if it fails). */}
      {(!showImg || !loaded) && symbol}
      {showImg && (
        <img src={logo} alt="" width={size * 0.7} height={size * 0.7} style={loaded ? undefined : { display: 'none' }} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />
      )}
    </span>
  );
}

const shares = (n: number) => `${Number(n.toFixed(4))} ${n === 1 ? 'share' : 'shares'}`;

/** Same "Asset / Holding row" as crypto, for a stock position. */
export function StockRow({ holding, value, onClick }: { holding: StockHolding; value: string; onClick?: () => void }) {
  const { quote } = holding;
  return (
    <AssetRow
      market={{ id: `stock:${quote.symbol}`, symbol: quote.symbol, name: quote.name, price: quote.price, change24h: quote.change24h }}
      value={value}
      sub={shares(holding.shares)}
      icon={<StockIcon symbol={quote.symbol} logo={quote.logo} />}
      onClick={onClick}
    />
  );
}
