import { useEffect, useState } from 'react';
import { updateDepositAddresses } from '../../lib/actions';
import { DEPOSIT_COINS } from '../../lib/coins';
import { DEFAULT_DEPOSIT_ADDRESSES, depositAddress, isPlausibleAddress } from '../../lib/hotWallet';
import { useAction } from '../../hooks/useAction';
import { useAppState } from '../../hooks/useAppState';
import { Button } from '../Button';
import { CoinIcon } from '../CoinIcon';
import { TextField } from '../Field';
import { Icon } from '../Icon';
import { Modal } from '../Modal';

const current = (overrides?: Record<string, string>) => Object.fromEntries(DEPOSIT_COINS.map((c) => [c.id, depositAddress(c.id, overrides)]));

/** Admin editor for the deposit address shown to users for each supported coin. */
export function DepositAddressesPanel() {
  const { settings } = useAppState();
  const { run, pending } = useAction();
  const saved = current(settings.depositAddresses);
  const [draft, setDraft] = useState<Record<string, string>>(saved);
  const [confirming, setConfirming] = useState(false);

  // Pick up changes made in another tab.
  useEffect(() => setDraft(current(settings.depositAddresses)), [settings.depositAddresses]);

  const errors = Object.fromEntries(
    DEPOSIT_COINS.map((c) => {
      const v = (draft[c.id] ?? '').trim();
      return [c.id, !v ? 'Required.' : isPlausibleAddress(c.id, v) ? undefined : `Not a valid ${c.network} address.`];
    }),
  );
  const changed = DEPOSIT_COINS.filter((c) => (draft[c.id] ?? '').trim() !== saved[c.id]);
  const invalid = Object.values(errors).some(Boolean);

  return (
    <section className="panel stack-16 admin-settings__wide" aria-labelledby="addr-h">
      <div>
        <h2 id="addr-h" className="t-section">
          Deposit addresses
        </h2>
        <p className="t-body muted">Users see these on Receive and Add Balance → Deposit crypto. Only wallets you control: anything sent to a wrong address is lost.</p>
      </div>
      <div className="addr-grid">
        {DEPOSIT_COINS.map((c) => (
          <div key={c.id} className="addr-field">
            <CoinIcon coinId={c.id} size={36} />
            <TextField
              label={`${c.name} (${c.symbol}) · ${c.network}`}
              value={draft[c.id] ?? ''}
              onChange={(e) => setDraft({ ...draft, [c.id]: e.target.value })}
              error={errors[c.id]}
              spellCheck={false}
              autoComplete="off"
              hint={draft[c.id]?.trim() === DEFAULT_DEPOSIT_ADDRESSES[c.id] ? 'Demo default from .env, replace before going live' : undefined}
            />
          </div>
        ))}
      </div>
      <div className="row-gap row-gap--sm">
        <Button disabled={!changed.length || invalid} onClick={() => setConfirming(true)}>
          Review {changed.length || ''} change{changed.length === 1 ? '' : 's'}
        </Button>
        {changed.length > 0 && (
          <Button variant="ghost" onClick={() => setDraft(saved)}>
            Discard
          </Button>
        )}
      </div>

      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Change deposit addresses?"
        description="Users will be shown the new addresses straight away."
        size="sm"
        footer={
          <Button
            block
            loading={pending === 'addresses'}
            onClick={async () => {
              const r = await run('addresses', () => updateDepositAddresses(draft));
              if (r.ok) setConfirming(false);
            }}
          >
            Confirm change
          </Button>
        }
      >
        <ul className="stack-12">
          {changed.map((c) => (
            <li key={c.id} className="sent-item">
              <p className="t-label ink">{c.symbol}</p>
              <p className="t-caption muted addr-old">{saved[c.id]}</p>
              <p className="t-caption ink addr-new">→ {draft[c.id].trim()}</p>
            </li>
          ))}
        </ul>
        <div className="callout callout--warning mt-16">
          <Icon name="alert" size={20} />
          <p className="t-caption">Double-check each address on the wallet itself. Deposits already sent to an old address still arrive there.</p>
        </div>
      </Modal>
    </section>
  );
}
