import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

/** "List / Account setting" row. */
export function SettingRow({ icon, label, value, onClick }: { icon: IconName; label: string; value?: ReactNode; onClick: () => void }) {
  return (
    <button className="setting-row" onClick={onClick}>
      <Icon name={icon} size={24} />
      <span className="setting-row__label">{label}</span>
      {value && <span className="setting-row__value">{value}</span>}
      <Icon name="chevron" size={24} />
    </button>
  );
}
