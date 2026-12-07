import type { IconName } from './Icon';
import { Icon } from './Icon';

export interface ActionTile {
  key: string;
  label: string;
  icon: IconName;
  onClick: () => void;
  disabled?: boolean;
}

/** "Actions / Money movement" tile group (also used for card quick controls). */
/** Home "money movement" row: circular buttons with the label underneath. */
export function ActionCircles({ items, label }: { items: ActionTile[]; label: string }) {
  return (
    <div className="circles" role="group" aria-label={label}>
      {items.map((a) => (
        <button key={a.key} className="circle-action" onClick={a.onClick} disabled={a.disabled}>
          <span className="circle-action__btn">
            <Icon name={a.icon} size={26} />
          </span>
          <span className="circle-action__label">{a.label}</span>
        </button>
      ))}
    </div>
  );
}

export function ActionTiles({ items, tall, label }: { items: ActionTile[]; tall?: boolean; label: string }) {
  return (
    <div className={`tiles ${tall ? 'tiles--tall' : ''}`} role="group" aria-label={label}>
      {items.map((a) => (
        <button key={a.key} className="tile" onClick={a.onClick} disabled={a.disabled}>
          <Icon name={a.icon} size={24} className="tile__icon" />
          <span className="tile__label">{a.label}</span>
        </button>
      ))}
    </div>
  );
}
