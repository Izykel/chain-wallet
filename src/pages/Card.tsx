import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ActionTiles } from '../components/ActionTiles';
import { Button } from '../components/Button';
import { TextField, Toggle } from '../components/Field';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { PageHeader } from '../components/PageHeader';
import { Spinner } from '../components/Spinner';
import { VirtualCard } from '../components/VirtualCard';
import { cardFee, payCardActivation, setCardFrozen, updateCardSettings } from '../lib/actions';
import { LIMITS } from '../lib/config';
import { parseAmount, usdLabel } from '../lib/format';
import { useAction } from '../hooks/useAction';
import { useAppState, useUser } from '../hooks/useAppState';
import { useMoney } from '../hooks/useMoney';
import { useToast } from '../hooks/useToast';

export default function Card() {
  const user = useUser();
  const { settings } = useAppState();
  const navigate = useNavigate();
  const money = useMoney();
  const toast = useToast();
  const { run, pending } = useAction();
  const [revealed, setRevealed] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [limitStr, setLimitStr] = useState(String(user.card.spendLimit));
  const [online, setOnline] = useState(user.card.onlinePayments);
  const card = user.card;
  const fee = cardFee(settings);
  const active = card.status === 'active';

  // Auto-hide revealed details after 20s.
  useEffect(() => {
    if (!revealed) return;
    const t = setTimeout(() => setRevealed(false), 20_000);
    return () => clearTimeout(t);
  }, [revealed]);

  const requireActive = () => {
    toast.info(card.status === 'pending' ? 'Your card is still activating. Almost there.' : 'Activate your card to use this.');
    return false;
  };

  const activate = async () => {
    const res = await run('activate', () => payCardActivation(user.id));
    if (res.ok) setConfirmOpen(false);
  };

  const saveSettings = async () => {
    const res = await run('settings', () => updateCardSettings(user.id, { spendLimit: parseAmount(limitStr), onlinePayments: online }));
    if (res.ok) setSettingsOpen(false);
  };

  return (
    <div>
      <PageHeader title="Card" subtitle="Everyday spending. One simple card." />
      <div className="grid-2">
        <div className="stack-16">
          <VirtualCard card={card} holder={user.name} revealed={revealed} />

          {card.status === 'inactive' && (
            <div className="card-status card-status--inactive">
              <Icon name="lock" size={24} />
              <span className="t-14-semi">Not activated</span>
              <span className="card-status__end">{fee === 0 ? 'Free during promo' : `${money(fee)} one-time`}</span>
            </div>
          )}
          {card.status === 'pending' && (
            <div className="card-status card-status--pending" role="status">
              <Spinner size={20} label="Confirming payment" />
              <span className="t-14-semi">Payment pending</span>
              <span className="card-status__end">Confirming…</span>
            </div>
          )}
          {active && !card.frozen && (
            <div className="card-status card-status--active">
              <Icon name="check" size={24} />
              <span className="t-14-semi">Active</span>
              <span className="card-status__end">Ready to use</span>
            </div>
          )}
          {active && card.frozen && (
            <div className="card-status card-status--frozen">
              <Icon name="freeze" size={24} />
              <span className="t-14-semi">Frozen</span>
              <span className="card-status__end">Payments paused</span>
            </div>
          )}

          {card.status === 'inactive' ? (
            <div className="activate-panel">
              <p className="t-section">Activate your crypto card</p>
              <p className="t-body muted">Spend your wallet balance anywhere Visa is accepted. Activation is a one-time {fee === 0 ? 'step, free right now' : `fee of ${money(fee)}`}.</p>
              <ol className="steps" aria-label="Activation steps">
                <li className="is-current">Pay activation</li>
                <li>Payment confirmed</li>
                <li>Card active</li>
              </ol>
              <Button block size="lg" onClick={() => (user.status === 'suspended' ? toast.error('Your account is suspended.') : setConfirmOpen(true))}>
                {fee === 0 ? 'Activate for free' : `Activate for ${money(fee)}`}
              </Button>
              {settings.cardPromoFree && settings.cardFee > 0 && (
                <p className="t-caption muted center">
                  Promo: <s>{money(settings.cardFee)}</s> → Free
                </p>
              )}
            </div>
          ) : (
            <ActionTiles
              tall
              label="Card quick controls"
              items={[
                { key: 'view', label: revealed ? 'Hide details' : 'View details', icon: 'eye', onClick: () => (active ? setRevealed((v) => !v) : requireActive()) },
                {
                  key: 'freeze',
                  label: card.frozen ? 'Unfreeze' : 'Freeze card',
                  icon: 'freeze',
                  onClick: () => (active ? run('freeze', () => setCardFrozen(user.id, !card.frozen)) : requireActive()),
                },
                {
                  key: 'settings',
                  label: 'Settings',
                  icon: 'settingsBlue',
                  onClick: () => {
                    setLimitStr(String(card.spendLimit));
                    setOnline(card.onlinePayments);
                    setSettingsOpen(true);
                  },
                },
              ]}
            />
          )}
        </div>

        <div>
          <h2 className="t-section mb-12">Card overview</h2>
          <div className="overview-card">
            <div className="overview-card__row">
              <span className="t-body muted">Linked wallet</span>
              <span className="t-label ink">{user.prefs.currency}</span>
            </div>
            <hr />
            <div className="overview-card__row">
              <span className="t-body muted">Available balance</span>
              <span className="t-section">{money(user.usd)}</span>
            </div>
            {active && (
              <>
                <hr />
                <div className="overview-card__row">
                  <span className="t-body muted">Daily spending limit</span>
                  <span className="t-label ink">{money(card.spendLimit)}</span>
                </div>
              </>
            )}
          </div>
          {user.usd < 1 && (
            <Button variant="secondary" block className="mt-12" onClick={() => navigate('/add-balance')}>
              Add balance
            </Button>
          )}
          <p className="privacy-note">
            <Icon name="shield" size={24} />
            Card details stay private until you reveal them.
          </p>
        </div>
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Confirm activation"
        size="sm"
        footer={
          <div className="row-gap">
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button onClick={activate} loading={pending === 'activate'}>
              {fee === 0 ? 'Activate' : `Pay ${money(fee)}`}
            </Button>
          </div>
        }
      >
        <dl className="quote">
          <div>
            <dt>Activation fee</dt>
            <dd className="t-label ink">{fee === 0 ? 'Free (promo)' : money(fee)}</dd>
          </div>
          <div>
            <dt>Paid from</dt>
            <dd>Wallet balance · {money(user.usd)}</dd>
          </div>
          <div>
            <dt>Charged</dt>
            <dd>One-time, no monthly fees</dd>
          </div>
        </dl>
      </Modal>

      <Modal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Card settings"
        footer={
          <Button block onClick={saveSettings} loading={pending === 'settings'} disabled={!active}>
            Save settings
          </Button>
        }
      >
        {!active && <p className="t-caption muted mb-12">Settings become editable once the card is active.</p>}
        <div className="stack-16">
          <TextField label="Daily spending limit (USD)" inputMode="numeric" value={limitStr} onChange={(e) => setLimitStr(e.target.value)} disabled={!active} hint={`Between ${usdLabel(LIMITS.spendLimitMinUsd)} and ${usdLabel(LIMITS.spendLimitMaxUsd)}`} />
          <Toggle label="Online payments" description="Allow e-commerce and in-app purchases" checked={online} onChange={setOnline} disabled={!active} />
        </div>
      </Modal>
    </div>
  );
}
