import { useMemo, useState } from 'react';
import { sendBroadcast } from '../../lib/actions';
import { formatDate } from '../../lib/format';
import { useAction } from '../../hooks/useAction';
import { useAppState } from '../../hooks/useAppState';
import type { AppNotification, BroadcastAudience } from '../../types';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { Segmented, SelectField, TextArea, TextField } from '../Field';
import { StatusBadge } from '../StatusBadge';

const TONES: { value: AppNotification['tone']; label: string }[] = [
  { value: 'info', label: 'Info' },
  { value: 'success', label: 'Good news' },
  { value: 'warning', label: 'Warning' },
  { value: 'error', label: 'Urgent' },
];

const AUDIENCE_LABEL: Record<BroadcastAudience, string> = { all: 'All users', selected: 'Selected users', individual: 'One user' };

export function NotificationsPanel() {
  const { users, broadcasts = [] } = useAppState();
  const { run, pending } = useAction();
  const [audience, setAudience] = useState<BroadcastAudience>('all');
  const [selected, setSelected] = useState<string[]>([]);
  const [individual, setIndividual] = useState('');
  const [q, setQ] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [tone, setTone] = useState<AppNotification['tone']>('info');
  const [touched, setTouched] = useState(false);

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    return users.filter((u) => !t || u.name.toLowerCase().includes(t) || u.email.toLowerCase().includes(t));
  }, [users, q]);

  const recipients = audience === 'all' ? users.map((u) => u.id) : audience === 'selected' ? selected : individual ? [individual] : [];
  const errors = {
    to: recipients.length ? undefined : audience === 'individual' ? 'Choose a user.' : 'Choose at least one user.',
    title: title.trim() ? (title.trim().length > 80 ? 'Keep it under 80 characters.' : undefined) : 'Add a title.',
    body: body.trim() ? (body.trim().length > 500 ? 'Keep it under 500 characters.' : undefined) : 'Write a message.',
  };
  const invalid = Object.values(errors).some(Boolean);

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const allFilteredSelected = filtered.length > 0 && filtered.every((u) => selected.includes(u.id));

  const submit = async () => {
    setTouched(true);
    if (invalid) return;
    const r = await run('broadcast', () => sendBroadcast({ audience, userIds: recipients, title, body, tone }));
    if (r.ok) {
      setTitle('');
      setBody('');
      setTouched(false);
    }
  };

  const nameOf = (id: string) => users.find((u) => u.id === id)?.name ?? 'Unknown user';

  return (
    <div className="admin-settings">
      <section className="panel stack-16" aria-labelledby="bc-new">
        <h2 id="bc-new" className="t-section">
          New notification
        </h2>
        <div className="stack-8">
          <p className="field__label">Send to</p>
          <Segmented
            label="Audience"
            value={audience}
            onChange={setAudience}
            options={[
              { value: 'all', label: 'All users' },
              { value: 'selected', label: 'Selected' },
              { value: 'individual', label: 'One user' },
            ]}
          />
        </div>

        {audience === 'all' && <p className="t-body muted">Every account ({users.length}) will get this in their notifications, including suspended ones.</p>}

        {audience === 'individual' && (
          <SelectField label="User" value={individual} onChange={(e) => setIndividual(e.target.value)} error={touched ? errors.to : undefined}>
            <option value="">Choose a user…</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} · {u.email}
              </option>
            ))}
          </SelectField>
        )}

        {audience === 'selected' && (
          <div className="stack-8">
            <TextField label="Find users" type="search" placeholder="Name or email" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="row-between">
              <span className="t-caption muted">{selected.length} selected</span>
              <button
                type="button"
                className="link-btn"
                onClick={() => setSelected((s) => (allFilteredSelected ? s.filter((id) => !filtered.some((u) => u.id === id)) : [...new Set([...s, ...filtered.map((u) => u.id)])]))}
              >
                {allFilteredSelected ? 'Clear' : 'Select all'}
              </button>
            </div>
            <ul className="pick-list" aria-label="Users">
              {filtered.map((u) => (
                <li key={u.id}>
                  <label className="pick-list__item">
                    <input type="checkbox" aria-label={`Send to ${u.name}`} checked={selected.includes(u.id)} onChange={() => toggle(u.id)} />
                    <Avatar user={u} size={32} />
                    <span className="pick-list__text">
                      <span className="t-label ink block">{u.name}</span>
                      <span className="t-caption muted">{u.email}</span>
                    </span>
                    {u.status === 'suspended' && <StatusBadge status="suspended" />}
                  </label>
                </li>
              ))}
              {!filtered.length && <li className="t-caption muted pick-list__empty">No users match “{q}”.</li>}
            </ul>
            {touched && errors.to && <p className="field__error">{errors.to}</p>}
          </div>
        )}

        <TextField label="Title" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} error={touched ? errors.title : undefined} placeholder="e.g. Scheduled maintenance tonight" />
        <TextArea label="Message" value={body} maxLength={500} rows={4} onChange={(e) => setBody(e.target.value)} error={touched ? errors.body : undefined} hint={`${body.trim().length}/500`} />
        <SelectField label="Type" value={tone} onChange={(e) => setTone(e.target.value as AppNotification['tone'])}>
          {TONES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </SelectField>
        <Button block size="lg" loading={pending === 'broadcast'} onClick={submit}>
          Send to {audience === 'all' ? `all ${users.length} users` : recipients.length === 1 ? nameOf(recipients[0]) : `${recipients.length} users`}
        </Button>
      </section>

      <section className="panel stack-16" aria-labelledby="bc-sent">
        <h2 id="bc-sent" className="t-section">
          Sent
        </h2>
        {broadcasts.length === 0 ? (
          <p className="t-body muted">Notifications you send will be listed here.</p>
        ) : (
          <ul className="stack-12">
            {broadcasts.map((b) => (
              <li key={b.id} className="sent-item">
                <div className="row-between">
                  <span className="t-label ink">{b.title}</span>
                  <span className="t-caption muted">{formatDate(b.sentAt, true)}</span>
                </div>
                <p className="t-body muted">{b.body}</p>
                <p className="t-caption muted">
                  {AUDIENCE_LABEL[b.audience]}
                  {b.audience !== 'all' && ` · ${b.userIds.length === 1 ? nameOf(b.userIds[0]) : `${b.userIds.length} users`}`}
                  {b.audience === 'all' && ` · ${b.userIds.length} users`} · {TONES.find((t) => t.value === b.tone)?.label}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
