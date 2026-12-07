import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SUPPORTED_COINS } from '../lib/coins';
import { usePrices } from '../hooks/usePrices';
import { useToast } from '../hooks/useToast';
import { CoinIcon } from './CoinIcon';
import { Icon } from './Icon';

interface BalanceCardProps {
  total: string;
  currency: string;
  loading?: boolean;
}

/** "Wallet / Layered balance" from the design system. */
export function BalanceCard({ total, currency, loading }: BalanceCardProps) {
  const navigate = useNavigate();
  const { markets, refresh } = usePrices();
  const toast = useToast();
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const tokens = SUPPORTED_COINS.slice(0, 3);
  const extra = SUPPORTED_COINS.length - tokens.length;

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [menu]);

  return (
    <section className="balance" aria-label="Spot wallet balance">
      <div className="balance__layer balance__layer--orange" aria-hidden />
      <div className="balance__layer balance__layer--periwinkle" aria-hidden />
      <div className="balance__card">
        <p className="balance__label">Spot Wallet Value</p>
        <p className={`balance__value ${loading ? 'is-loading' : ''}`} aria-live="polite">
          {total}
        </p>
        <button className="balance__tokens" onClick={() => navigate('/markets')} aria-label={`View all ${SUPPORTED_COINS.length} supported assets`}>
          {tokens.map((c) => (
            <CoinIcon key={c.id} coinId={c.id} image={markets[c.id]?.image} size={32} variant="token" />
          ))}
          <span className="balance__more-chip">+{extra}</span>
        </button>
        <button className="balance__add" onClick={() => navigate('/add-balance')}>
          <Icon name="plus" size={20} />
          Add Balance
        </button>
        <p className="balance__caption">Available in {currency}</p>
        <div className="balance__menu" ref={menuRef}>
          <button className="balance__menu-btn" aria-label="More wallet options" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
            <Icon name="more" size={44} />
          </button>
          {menu && (
            <div className="menu" role="menu">
              <button role="menuitem" onClick={() => { setMenu(false); refresh().then(() => toast.success('Prices refreshed')); }}>
                <Icon name="refresh" size={18} /> Refresh prices
              </button>
              <button role="menuitem" onClick={() => { setMenu(false); navigate('/markets'); }}>
                <Icon name="chart" size={18} /> Markets
              </button>
              <button role="menuitem" onClick={() => { setMenu(false); navigate('/activity'); }}>
                <Icon name="clock" size={18} /> Transaction history
              </button>
              <button role="menuitem" onClick={() => { setMenu(false); navigate('/withdraw'); }}>
                <Icon name="bank" size={18} /> Withdraw
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
