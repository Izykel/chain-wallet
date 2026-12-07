import type { ReactNode } from 'react';
import type { CoinMarket } from '../types';
import { formatCrypto, formatPct } from '../lib/format';
import { CoinIcon } from './CoinIcon';

interface AssetRowProps {
  market: CoinMarket;
  amount?: number;
  value: string;
  onClick?: () => void;
  /** Replaces the coin icon (e.g. a stock logo). */
  icon?: ReactNode;
  /** Replaces the ticker/amount line (e.g. "4 shares"). */
  sub?: string;
}

/** "Asset / Holding row" — live icon, name, ticker/amount, value and 24h change. */
export function AssetRow({ market, amount, value, onClick, icon, sub }: AssetRowProps) {
  const ch = market.change24h;
  const tone = ch === null || ch === undefined || Math.abs(ch) < 0.005 ? 'flat' : ch > 0 ? 'up' : 'down';
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className="asset-row" onClick={onClick}>
      {icon ?? <CoinIcon coinId={market.id} image={market.image} size={40} />}
      <span className="asset-row__main">
        <span className="asset-row__name">{market.name}</span>
        <span className="asset-row__sub">{sub ?? (amount !== undefined ? formatCrypto(amount, market.symbol) : market.symbol)}</span>
      </span>
      <span className="asset-row__end">
        <span className="asset-row__value">{value}</span>
        <span className={`asset-row__change asset-row__change--${tone}`}>{formatPct(ch)}</span>
      </span>
    </Tag>
  );
}
