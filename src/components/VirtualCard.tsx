import type { CardInfo } from '../types';
import { Icon } from './Icon';

interface VirtualCardProps {
  card: CardInfo;
  holder: string;
  revealed: boolean;
}

function groups(n: string) {
  return n.match(/.{1,4}/g) ?? [];
}

/** "Card / Virtual payment". Shows lock/frozen overlays for non-active states. */
export function VirtualCard({ card, holder, revealed }: VirtualCardProps) {
  const g = groups(card.number);
  const masked = `••••  ••••  ••••  ${g[3] ?? '0000'}`;
  const locked = card.status !== 'active';
  return (
    <div className={`vcard ${locked ? 'vcard--locked' : ''} ${card.frozen ? 'vcard--frozen' : ''}`} aria-label={`Virtual Visa card ending ${g[3]}`} role="img">
      <div className="vcard__top">
        <span className="vcard__kicker">VIRTUAL CARD</span>
        <span className="vcard__brand">VISA</span>
      </div>
      <span className="vcard__chip" aria-hidden>
        <i />
        <b />
      </span>
      <p className="vcard__number">{revealed && !locked ? g.join('  ') : masked}</p>
      <div className="vcard__bottom">
        <span className="vcard__holder">{holder}</span>
        <span className="vcard__valid">
          {revealed && !locked ? `CVV ${card.cvv}   ` : ''}VALID THRU&nbsp;&nbsp;{card.expiry}
        </span>
      </div>
      {locked && (
        <div className="vcard__overlay">
          <Icon name="lock" size={28} />
          <span>{card.status === 'pending' ? 'Activating…' : 'Not activated'}</span>
        </div>
      )}
      {!locked && card.frozen && (
        <div className="vcard__overlay vcard__overlay--frozen">
          <Icon name="freeze" size={28} />
          <span>Frozen</span>
        </div>
      )}
    </div>
  );
}
