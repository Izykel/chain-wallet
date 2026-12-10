import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { CopyButton } from '../components/CopyButton';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { appUrl } from '../lib/config';
import { formatDate } from '../lib/format';
import { useAppState, useUser } from '../hooks/useAppState';
import { useMoney } from '../hooks/useMoney';
import { useToast } from '../hooks/useToast';

export default function Refer() {
  const user = useUser();
  const { users, settings, transactions } = useAppState();
  const money = useMoney();
  const toast = useToast();
  const reward = settings.referralRewardUsd ?? 0;
  const bonus = settings.signupBonusUsd ?? 0;
  const link = appUrl(`register?ref=${user.referralCode}`);

  const friends = users.filter((u) => u.referredBy === user.id).sort((a, b) => b.joinedAt - a.joinedAt);
  const verified = friends.filter((f) => f.referralRewardedAt).length;
  const paid = Object.fromEntries(transactions.filter((t) => t.userId === user.id && t.type === 'referral' && t.refId).map((t) => [t.refId!, t.usd]));
  const earned = transactions.filter((t) => t.userId === user.id && t.type === 'referral').reduce((s, t) => s + t.usd, 0);

  const share = async () => {
    const text = `Join me on Chain Wallet${bonus > 0 ? ` and get ${money(bonus)} free` : ''}. Use my code ${user.referralCode}.`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Chain Wallet', text, url: link });
      } catch {
        /* user closed the share sheet */
      }
    } else {
      try {
        await navigator.clipboard.writeText(`${text} ${link}`);
        toast.success('Invite copied. Paste it anywhere to share.');
      } catch {
        toast.error('Couldn’t copy. Copy the link above instead.');
      }
    }
  };

  return (
    <div>
      <PageHeader title="Refer & earn" subtitle="Invite friends to Chain Wallet." back />

      <div className="earn-hero">
        <div>
          <p className="earn-hero__kicker">Referral reward</p>
          <p className="earn-hero__rate">
            {money(reward)} <span>per verified friend</span>
          </p>
          <p className="earn-hero__sub">{bonus > 0 ? `Your friends get ${money(bonus)} free when they sign up.` : 'Share your code with friends.'}</p>
        </div>
        <Icon name="gift" size={24} className="earn-hero__icon ink-blue" />
      </div>

      <div className="grid-2 mt-20">
        <section className="panel stack-16" aria-labelledby="ref-code">
          <h2 id="ref-code" className="t-section">
            Your invite
          </h2>
          <div className="address-box">
            <p className="t-caption muted">Referral code</p>
            <div className="address-box__row">
              <span className="refer-code">{user.referralCode}</span>
              <CopyButton value={user.referralCode} label="Copy code" what="Referral code copied" />
            </div>
          </div>
          <div className="address-box">
            <p className="t-caption muted">Invite link</p>
            <div className="address-box__row">
              <code className="address-box__value">{link}</code>
              <CopyButton value={link} label="Copy link" what="Invite link copied" />
            </div>
          </div>
          <Button block size="lg" onClick={share} icon={<Icon name="share" size={20} />}>
            Share invite
          </Button>
          <h3 className="t-label ink">How it works</h3>
          <ol className="refer-steps">
            <li>
              <p className="t-body">Your friend signs up with your code or link{bonus > 0 ? ` and gets ${money(bonus)} free` : ''}.</p>
            </li>
            <li>
              <p className="t-body">They verify their identity in the app.</p>
            </li>
            <li>
              <p className="t-body">You get {money(reward)} in your wallet, once per friend.</p>
            </li>
          </ol>
        </section>

        <section aria-labelledby="ref-friends">
          <div className="summary-card">
            <div>
              <p className="t-caption muted">Friends joined</p>
              <p className="t-section tabular">{friends.length}</p>
            </div>
            <div>
              <p className="t-caption muted">Verified</p>
              <p className="t-section tabular">{verified}</p>
            </div>
            <div>
              <p className="t-caption muted">You earned</p>
              <p className="t-section positive tabular">{money(earned)}</p>
            </div>
          </div>
          <div className="section-head section-head--spaced">
            <h2 id="ref-friends" className="t-section">
              Your friends
            </h2>
          </div>
          {friends.length ? (
            <ul className="list-card">
              {friends.map((f) => (
                <li key={f.id} className="referral-row">
                  <Avatar user={f} size={36} />
                  <span className="referral-row__main">
                    <span className="t-label ink block">{f.name}</span>
                    <span className="t-caption muted">Joined {formatDate(f.joinedAt)}</span>
                  </span>
                  {f.referralRewardedAt ? (
                    <StatusBadge label={`+${money(paid[f.id] ?? reward)}`} tone="positive" />
                  ) : f.status === 'suspended' ? (
                    <StatusBadge status="suspended" />
                  ) : (
                    <StatusBadge label="Not verified yet" tone="warning" />
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="users" title="No friends yet" body="Share your code. Friends who join show up here." />
          )}
        </section>
      </div>
    </div>
  );
}
