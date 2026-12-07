import { Icon } from './Icon';

type Tone = 'positive' | 'warning' | 'negative' | 'neutral' | 'info';

const LABELS: Record<string, { label: string; tone: Tone }> = {
  pending: { label: 'Pending', tone: 'warning' },
  approved: { label: 'Approved', tone: 'positive' },
  completed: { label: 'Completed', tone: 'positive' },
  rejected: { label: 'Rejected', tone: 'negative' },
  failed: { label: 'Failed', tone: 'negative' },
  verified: { label: 'Verified', tone: 'positive' },
  unverified: { label: 'Not verified', tone: 'neutral' },
  active: { label: 'Active', tone: 'positive' },
  suspended: { label: 'Suspended', tone: 'negative' },
  closed: { label: 'Closed', tone: 'neutral' },
};

export function StatusBadge({ status, label, tone }: { status?: string; label?: string; tone?: Tone }) {
  const conf = status ? LABELS[status] : undefined;
  const t = tone ?? conf?.tone ?? 'neutral';
  return (
    <span className={`badge badge--${t}`}>
      {t === 'positive' && <Icon name="check" size={14} />}
      {label ?? conf?.label ?? status}
    </span>
  );
}
