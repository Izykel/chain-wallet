import { useEffect } from 'react';
import { markNotificationsRead } from '../lib/actions';
import { timeAgo } from '../lib/format';
import type { AppNotification } from '../types';
import { EmptyState } from './EmptyState';
import { Icon } from './Icon';
import { Modal } from './Modal';

export function NotificationsModal({ open, onClose, userId, items }: { open: boolean; onClose: () => void; userId: string; items: AppNotification[] }) {
  useEffect(() => {
    if (!open) return;
    // Mark as read shortly after opening so unread styling is visible first.
    const t = setTimeout(() => markNotificationsRead(userId), 1500);
    return () => clearTimeout(t);
  }, [open, userId]);

  return (
    <Modal open={open} onClose={onClose} title="Notifications" description="Updates on deposits, withdrawals and your account.">
      {items.length === 0 ? (
        <EmptyState icon="bell" title="You’re all caught up" />
      ) : (
        <ul className="notif-list">
          {items.map((n) => (
            <li key={n.id} className={`notif notif--${n.tone} ${n.read ? '' : 'is-unread'}`}>
              <span className="notif__icon">
                <Icon name={n.tone === 'success' ? 'check' : n.tone === 'error' ? 'alert' : 'info'} size={18} />
              </span>
              <div>
                <p className="t-label ink">{n.title}</p>
                <p className="t-caption muted">{n.body}</p>
                <p className="t-caption muted">{timeAgo(n.createdAt)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
