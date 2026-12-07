import { clearSavedDepositAddresses } from '../../lib/actions';
import { DEPOSIT_COINS } from '../../lib/coins';
import { timeAgo } from '../../lib/format';
import { depositAddress, isPlaceholderAddress } from '../../lib/hotWallet';
import { useAction } from '../../hooks/useAction';
import { useAppState } from '../../hooks/useAppState';
import { Button } from '../Button';
import { CoinIcon } from '../CoinIcon';
import { CopyButton } from '../CopyButton';
import { Icon } from '../Icon';
import { StatusBadge } from '../StatusBadge';

const WATCHED = /deposit address/i;

/**
 * Read-only monitor for the deposit addresses users are shown. Addresses come from .env at
 * build time and can't be edited here, so a hijacked admin session can't redirect deposits.
 * Anything that tries to change them (or addresses saved by an older version) is flagged.
 */
export function DepositAddressesPanel() {
  const { settings, audit } = useAppState();
  const { run, pending } = useAction();
  const saved = settings.depositAddresses ?? {};
  const tampered = DEPOSIT_COINS.filter((c) => saved[c.id]?.trim() && saved[c.id].trim() !== depositAddress(c.id));
  const events = audit.filter((a) => WATCHED.test(a.action)).slice(0, 5);
  const placeholders = DEPOSIT_COINS.filter((c) => isPlaceholderAddress(depositAddress(c.id)));

  return (
    <section className="panel stack-16 admin-settings__wide" aria-labelledby="addr-h">
      <div className="row-between addr-head">
        <div>
          <h2 id="addr-h" className="t-section">
            Deposit addresses
          </h2>
          <p className="t-body muted">Monitoring only. These are the addresses users see on Receive and Add Balance, fixed from the server’s .env.</p>
        </div>
        <Button variant="secondary" disabled title="Editing is turned off" icon={<Icon name="lock" size={18} />}>
          Editing locked
        </Button>
      </div>

      {tampered.length > 0 ? (
        <div className="callout callout--negative" role="alert">
          <Icon name="alert" size={20} />
          <div className="callout__body stack-8">
            <p className="t-label">Someone saved different addresses for {tampered.map((c) => c.symbol).join(', ')}.</p>
            <p className="t-caption">They are ignored: users still see the .env addresses below. Check who has admin access, then remove the saved values.</p>
            <ul className="stack-4">
              {tampered.map((c) => (
                <li key={c.id} className="t-caption addr-old">
                  {c.symbol}: {saved[c.id]}
                </li>
              ))}
            </ul>
            <div>
              <Button size="sm" variant="secondary" loading={pending === 'clear'} onClick={() => run('clear', clearSavedDepositAddresses)}>
                Remove saved values
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="callout callout--positive">
          <Icon name="shield" size={20} />
          <p className="t-caption">All addresses match the server configuration. No changes detected.</p>
        </div>
      )}

      <ul className="addr-list">
        {DEPOSIT_COINS.map((c) => {
          const addr = depositAddress(c.id);
          const changed = tampered.includes(c);
          return (
            <li key={c.id} className="addr-item">
              <CoinIcon coinId={c.id} size={36} />
              <div className="addr-item__main">
                <p className="t-label ink">
                  {c.name} ({c.symbol}) <span className="t-caption muted">· {c.network}</span>
                </p>
                <code className="addr-item__value" title={addr}>
                  <b>{addr.slice(0, 6)}</b>
                  {addr.slice(6, -6)}
                  <b>{addr.slice(-6)}</b>
                </code>
              </div>
              {changed ? (
                <StatusBadge tone="negative" label="Change blocked" />
              ) : isPlaceholderAddress(addr) ? (
                <StatusBadge tone="warning" label="Demo placeholder" />
              ) : (
                <StatusBadge tone="positive" label="Verified" />
              )}
              <CopyButton value={addr} label={`Copy ${c.symbol} address`} what={`${c.symbol} address copied`} />
            </li>
          );
        })}
      </ul>

      {placeholders.length > 0 && (
        <p className="t-caption muted">
          {placeholders.map((c) => c.symbol).join(', ')} {placeholders.length === 1 ? 'uses' : 'use'} a built-in demo address nobody controls. Set VITE_HOT_WALLET_BTC / _EVM / _SOL in .env before accepting real funds.
        </p>
      )}

      <div>
        <p className="t-label ink">Recent activity</p>
        {events.length ? (
          <ul className="stack-8 mt-8">
            {events.map((e) => (
              <li key={e.id} className="t-caption">
                <span className={/blocked/i.test(e.action) ? 'negative' : 'ink'}>{e.action}</span> <span className="muted">· {timeAgo(e.at)}</span>
                <span className="muted addr-old"> {e.target}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="t-caption muted mt-8">No change attempts recorded.</p>
        )}
      </div>
    </section>
  );
}
