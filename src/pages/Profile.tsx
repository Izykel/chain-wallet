import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { Segmented, SelectField, TextField, Toggle } from '../components/Field';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { PageHeader } from '../components/PageHeader';
import { ProfilePhotoEditor } from '../components/ProfilePhotoEditor';
import { SettingRow } from '../components/SettingRow';
import { StatusBadge } from '../components/StatusBadge';
import { signOut, updatePrefs, updateProfile } from '../lib/actions';
import { formatDate } from '../lib/format';
import { resetDemoData } from '../lib/store';
import { REMOTE } from '../lib/supabase';
import { useAction } from '../hooks/useAction';
import { useUser } from '../hooks/useAppState';
import { useToast } from '../hooks/useToast';
import { type ThemePref, useTheme } from '../hooks/useTheme';
import type { Currency } from '../types';
import { DISPLAY_CURRENCIES, KYC_THRESHOLD_USD } from '../lib/config';

const validCurrency = (c: string | undefined): Currency => (DISPLAY_CURRENCIES.some((d) => d.code === c) ? (c as Currency) : 'USD');
import { supportMailto } from '../lib/config';

type Sheet = 'personal' | 'security' | 'notifications' | 'currency' | 'appearance' | 'help' | 'signout' | null;

const THEME_LABEL: Record<ThemePref, string> = { system: 'System', light: 'Light', dark: 'Dark' };

const FAQ = [
  { q: 'How long do deposits take?', a: 'Deposits are credited after our team confirms them, usually within a few hours on business days.' },
  { q: 'Why do I need to verify my identity?', a: `Verification protects your account. It’s needed to send or withdraw more than $${KYC_THRESHOLD_USD.toLocaleString('en-US')} in one go.` },
  { q: 'How does Stake & earn work?', a: 'Staked funds earn the advertised rate for each period, accrued daily. You can withdraw back to your wallet at any time.' },
  { q: 'Is my card linked to my crypto?', a: 'Your card spends from your USD wallet balance. Swap crypto to USD to top it up.' },
];

export default function Profile() {
  const user = useUser();
  const navigate = useNavigate();
  const { pref: themePref, theme, setPref: setThemePref } = useTheme();
  const toast = useToast();
  const { run, pending } = useAction();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [form, setForm] = useState({ name: user.name, email: user.email, phone: user.phone ?? '' });
  const [currency, setCurrency] = useState<Currency>(validCurrency(user.prefs.currency));
  const [notif, setNotif] = useState(user.prefs.notifications);

  useEffect(() => {
    if (sheet === 'personal') setForm({ name: user.name, email: user.email, phone: user.phone ?? '' });
    if (sheet === 'currency') setCurrency(validCurrency(user.prefs.currency));
    if (sheet === 'notifications') setNotif(user.prefs.notifications);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet]);

  const close = () => setSheet(null);
  const kycLabel = { unverified: 'Not verified', pending: 'Under review', verified: 'Verified', rejected: 'Rejected' }[user.kyc];

  return (
    <div className="profile">
      <PageHeader title="Profile" subtitle="Your account, at a glance." />
      <div className="grid-2">
        <div>
          <div className="identity">
            <button className="avatar-btn" onClick={() => setSheet('personal')} aria-label="Change profile picture">
              <Avatar user={user} size={64} />
              <span className="avatar-btn__badge" aria-hidden>
                <Icon name="upload" size={12} />
              </span>
            </button>
            <div>
              <p className="t-heading">{user.name}</p>
              {user.kyc === 'verified' ? (
                <StatusBadge status="verified" />
              ) : (
                <button className="badge-btn" onClick={() => navigate('/verify')}>
                  <StatusBadge label={kycLabel} tone={user.kyc === 'pending' ? 'warning' : user.kyc === 'rejected' ? 'negative' : 'neutral'} />
                  {user.kyc !== 'pending' && <span className="link-btn t-caption">Verify now</span>}
                </button>
              )}
            </div>
          </div>

          <h2 className="t-section section-gap">Account</h2>
          <div className="list-card list-card--flat">
            <SettingRow icon="profile" label="Personal information" onClick={() => setSheet('personal')} />
            <SettingRow icon="shield" label="Security & privacy" onClick={() => setSheet('security')} />
            <SettingRow icon="bell" label="Notifications" onClick={() => setSheet('notifications')} />
            <SettingRow icon="gift" label="Refer & earn" onClick={() => navigate('/refer')} />
          </div>
        </div>

        <div>
          <h2 className="t-section section-gap section-gap--first-desktop">Preferences &amp; support</h2>
          <div className="list-card list-card--flat">
            <SettingRow icon="settings" label={`Currency · ${validCurrency(user.prefs.currency)}`} onClick={() => setSheet('currency')} />
            <SettingRow icon={theme === 'dark' ? 'moon' : 'sun'} label={`Appearance · ${THEME_LABEL[themePref]}`} onClick={() => setSheet('appearance')} />
            <SettingRow icon="help" label="Help & support" onClick={() => setSheet('help')} />
          </div>

          <button className="signout" onClick={() => setSheet('signout')}>
            <Icon name="logout" size={24} />
            Sign out
          </button>
          <p className="t-caption muted center mt-8">You’re in control of your financial data.</p>
        </div>
      </div>

      {/* Personal information */}
      <Modal
        open={sheet === 'personal'}
        onClose={close}
        title="Personal information"
        footer={
          <Button block onClick={async () => (await run('profile', () => updateProfile(user.id, form))).ok && close()} loading={pending === 'profile'}>
            Save changes
          </Button>
        }
      >
        <ProfilePhotoEditor user={user} />
        <form className="stack-16 mt-20" onSubmit={(e) => e.preventDefault()}>
          <TextField label="Display name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" />
          <TextField label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" />
          <TextField label="Phone (optional)" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} autoComplete="tel" />
          <p className="t-caption muted">Member since {formatDate(user.joinedAt)}</p>
        </form>
      </Modal>

      {/* Appearance */}
      <Modal open={sheet === 'appearance'} onClose={close} title="Appearance" description="Choose light or dark, or match your device. Saved on this device.">
        <Segmented<ThemePref>
          label="Theme"
          value={themePref}
          onChange={setThemePref}
          options={[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
      </Modal>

      {/* Security */}
      <Modal open={sheet === 'security'} onClose={close} title="Security & privacy">
        <div className="stack-16">
          <div className="kv">
            <span className="t-body muted">Identity verification</span>
            <StatusBadge label={kycLabel} tone={user.kyc === 'verified' ? 'positive' : user.kyc === 'pending' ? 'warning' : user.kyc === 'rejected' ? 'negative' : 'neutral'} />
          </div>
          {user.kyc !== 'verified' && user.kyc !== 'pending' && (
            <Button variant="secondary" onClick={() => { close(); navigate('/verify'); }}>
              Verify identity
            </Button>
          )}
          <Toggle
            label="Two-factor authentication"
            description="Require a one-time code for withdrawals and new devices"
            checked={user.prefs.twoFactor}
            onChange={(v) => run('2fa', () => updatePrefs(user.id, { twoFactor: v }, v ? 'Two-factor authentication on' : 'Two-factor authentication off'))}
          />
          <div className="kv">
            <span className="t-body muted">Connected wallet</span>
            <span className="t-label ink">{user.connectedWallet ? `${user.connectedWallet.slice(0, 6)}…${user.connectedWallet.slice(-4)}` : 'None'}</span>
          </div>
          {!REMOTE && (
          <Button
            variant="ghost"
            onClick={() => {
              resetDemoData();
              toast.success('Demo data reset');
              close();
            }}
          >
            Reset demo data
          </Button>
          )}
        </div>
      </Modal>

      {/* Notifications */}
      <Modal
        open={sheet === 'notifications'}
        onClose={close}
        title="Notifications"
        footer={
          <Button block onClick={async () => (await run('notif', () => updatePrefs(user.id, { notifications: notif }, 'Notification preferences saved'))).ok && close()} loading={pending === 'notif'}>
            Save
          </Button>
        }
      >
        <div className="stack-8">
          <Toggle label="Deposits" description="When a deposit is approved or rejected" checked={notif.deposits} onChange={(v) => setNotif({ ...notif, deposits: v })} />
          <Toggle label="Withdrawals" description="Status updates for withdrawals and sends" checked={notif.withdrawals} onChange={(v) => setNotif({ ...notif, withdrawals: v })} />
          <Toggle label="Stake & earn" description="Reward milestones and rate changes" checked={notif.earn} onChange={(v) => setNotif({ ...notif, earn: v })} />
          <Toggle label="Product news" description="Occasional updates and promos" checked={notif.marketing} onChange={(v) => setNotif({ ...notif, marketing: v })} />
        </div>
      </Modal>

      {/* Currency */}
      <Modal
        open={sheet === 'currency'}
        onClose={close}
        title="Display currency"
        description="Balances are held in USD and converted at live rates for display."
        size="sm"
        footer={
          <Button block onClick={async () => (await run('cur', () => updatePrefs(user.id, { currency }, `Currency set to ${currency}`))).ok && close()} loading={pending === 'cur'}>
            Save
          </Button>
        }
      >
        <SelectField label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
          {DISPLAY_CURRENCIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name} ({c.code})
            </option>
          ))}
        </SelectField>
      </Modal>

      {/* Help */}
      <Modal open={sheet === 'help'} onClose={close} title="Help & support">
        <div className="stack-8">
          {FAQ.map((f) => (
            <details key={f.q} className="faq">
              <summary>{f.q}</summary>
              <p className="t-body muted">{f.a}</p>
            </details>
          ))}
          <a className="btn btn--secondary btn--md btn--block mt-12" href={supportMailto('Chain Wallet support')}>
            <span>Email support</span>
          </a>
        </div>
      </Modal>

      {/* Sign out */}
      <Modal
        open={sheet === 'signout'}
        onClose={close}
        title="Sign out?"
        description="You’ll need to sign in again to access your wallet."
        size="sm"
        footer={
          <div className="row-gap">
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={pending === 'signout'}
              onClick={async () => {
                const r = await run('signout', signOut);
                if (r.ok) navigate('/signin', { replace: true });
              }}
            >
              Sign out
            </Button>
          </div>
        }
      >
        <span />
      </Modal>
    </div>
  );
}
