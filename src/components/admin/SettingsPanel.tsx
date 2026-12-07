import { useEffect, useState } from 'react';
import { updateSettings } from '../../lib/actions';
import { annualised } from '../../lib/earn';
import { parseAmount } from '../../lib/format';
import { resetDemoData } from '../../lib/store';
import { REMOTE } from '../../lib/supabase';
import { useAction } from '../../hooks/useAction';
import { useAppState } from '../../hooks/useAppState';
import { useToast } from '../../hooks/useToast';
import { Button } from '../Button';
import { TextField, Toggle } from '../Field';
import { DepositAddressesPanel } from './DepositAddressesPanel';

const SEASONS = [
  { label: 'Altcoin season', rate: 1.5, days: 60 },
  { label: 'Bitcoin season', rate: 1, days: 90 },
  { label: 'Neutral zone', rate: 0.8, days: 90 },
];

export function SettingsPanel() {
  const { settings } = useAppState();
  const { run, pending } = useAction();
  const toast = useToast();
  const [card, setCard] = useState({ fee: String(settings.cardFee), promo: settings.cardPromoFree });
  const [earn, setEarn] = useState({ rate: String(settings.earnRatePct), days: String(settings.earnPeriodDays), season: settings.seasonLabel });
  const [rewards, setRewards] = useState({ bonus: String(settings.signupBonusUsd ?? 0), referral: String(settings.referralRewardUsd ?? 0) });
  const [limits, setLimits] = useState({ minW: String(settings.minWithdrawalUsd), swapFee: String(settings.swapFeePct) });

  useEffect(() => {
    setCard({ fee: String(settings.cardFee), promo: settings.cardPromoFree });
    setEarn({ rate: String(settings.earnRatePct), days: String(settings.earnPeriodDays), season: settings.seasonLabel });
    setRewards({ bonus: String(settings.signupBonusUsd ?? 0), referral: String(settings.referralRewardUsd ?? 0) });
    setLimits({ minW: String(settings.minWithdrawalUsd), swapFee: String(settings.swapFeePct) });
  }, [settings]);

  const rate = parseAmount(earn.rate);
  const days = parseAmount(earn.days);

  return (
    <div className="admin-settings">
      <section className="panel stack-16">
        <h2 className="t-section">Crypto card</h2>
        <TextField label="Activation fee (USD)" inputMode="decimal" value={card.fee} onChange={(e) => setCard({ ...card, fee: e.target.value })} hint="One-time fee users pay to activate the card." />
        <Toggle label="Promo: free activation" description="Overrides the fee while enabled" checked={card.promo} onChange={(v) => setCard({ ...card, promo: v })} />
        <Button loading={pending === 'card'} onClick={() => run('card', () => updateSettings({ cardFee: parseAmount(card.fee), cardPromoFree: card.promo }))}>
          Save card settings
        </Button>
      </section>

      <section className="panel stack-16">
        <h2 className="t-section">Stake &amp; earn</h2>
        <div className="quick-amounts" role="group" aria-label="Season presets">
          {SEASONS.map((s) => (
            <button key={s.label} type="button" className="chip-btn chip-btn--outline" onClick={() => setEarn({ rate: String(s.rate), days: String(s.days), season: s.label })}>
              {s.label}
            </button>
          ))}
        </div>
        <TextField label="Season name" value={earn.season} onChange={(e) => setEarn({ ...earn, season: e.target.value })} />
        <div className="grid-2-tight">
          <TextField label="Interest (%)" inputMode="decimal" value={earn.rate} onChange={(e) => setEarn({ ...earn, rate: e.target.value })} />
          <TextField label="Every (days)" inputMode="numeric" value={earn.days} onChange={(e) => setEarn({ ...earn, days: e.target.value })} />
        </div>
        <p className="t-caption muted">{rate > 0 && days > 0 ? `≈ ${annualised(rate, days).toFixed(2)}% per year. ` : ''}Applies to new investments; existing positions keep their locked terms.</p>
        <Button loading={pending === 'earn'} onClick={() => run('earn', () => updateSettings({ earnRatePct: rate, earnPeriodDays: Math.round(days), seasonLabel: earn.season }))}>
          Save earn settings
        </Button>
      </section>

      <section className="panel stack-16">
        <h2 className="t-section">Rewards</h2>
        <TextField label="Sign-up bonus (USD)" inputMode="decimal" value={rewards.bonus} onChange={(e) => setRewards({ ...rewards, bonus: e.target.value })} hint="Free balance every new account gets. 0 turns it off." />
        <TextField label="Referral reward (USD)" inputMode="decimal" value={rewards.referral} onChange={(e) => setRewards({ ...rewards, referral: e.target.value })} hint="Paid to the referrer once their friend is verified. 0 turns it off." />
        <Button loading={pending === 'rewards'} onClick={() => run('rewards', () => updateSettings({ signupBonusUsd: parseAmount(rewards.bonus), referralRewardUsd: parseAmount(rewards.referral) }))}>
          Save rewards
        </Button>
      </section>

      <section className="panel stack-16">
        <h2 className="t-section">Limits &amp; fees</h2>
        <TextField label="Minimum withdrawal (USD)" inputMode="decimal" value={limits.minW} onChange={(e) => setLimits({ ...limits, minW: e.target.value })} />
        <TextField label="Swap fee (%)" inputMode="decimal" value={limits.swapFee} onChange={(e) => setLimits({ ...limits, swapFee: e.target.value })} />
        <Button loading={pending === 'limits'} onClick={() => run('limits', () => updateSettings({ minWithdrawalUsd: parseAmount(limits.minW), swapFeePct: parseAmount(limits.swapFee) }))}>
          Save limits
        </Button>
      </section>

      <DepositAddressesPanel />

      {!REMOTE && (
      <section className="panel stack-16">
        <h2 className="t-section">Demo data</h2>
        <p className="t-body muted">Restore the seeded users, requests and balances.</p>
        <Button variant="secondary" onClick={() => { resetDemoData(); toast.success('Demo data reset'); }}>
          Reset demo data
        </Button>
      </section>
      )}
    </div>
  );
}
