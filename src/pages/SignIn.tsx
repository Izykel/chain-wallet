import { useLocation, useNavigate } from 'react-router-dom';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { signIn } from '../lib/actions';
import { CURRENT_USER_ID } from '../lib/seed';
import { useAction } from '../hooks/useAction';
import { useAppState } from '../hooks/useAppState';

export default function SignIn() {
  const { users } = useAppState();
  const navigate = useNavigate();
  const location = useLocation();
  const { run, pending } = useAction();
  const demo = users.find((u) => u.id === CURRENT_USER_ID) ?? users[0];
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  return (
    <main className="auth">
      <div className="auth__card">
        <div className="brand brand--center">
          <img src="/favicon.svg" width={40} height={40} alt="" />
          <span>Chain Wallet</span>
        </div>
        <h1 className="t-heading center">A calmer way to manage money.</h1>
        <p className="t-body muted center">Hold, swap and spend crypto — with a card that just works.</p>

        <button
          className="account-pick"
          disabled={!!pending}
          onClick={async () => {
            const r = await run('signin', () => signIn(demo.id));
            if (r.ok) navigate(from, { replace: true });
          }}
        >
          <Avatar user={demo} size={44} />
          <span className="account-pick__text">
            <span className="t-label ink">Continue as {demo.name}</span>
            <span className="t-caption muted">{demo.email} · demo account</span>
          </span>
          {pending === 'signin' ? <span className="spinner" style={{ width: 18, height: 18 }} /> : <Icon name="chevron" size={24} />}
        </button>

        <p className="t-caption muted center">Demo build — data is stored in this browser only. Wire real authentication before launch.</p>
      </div>
    </main>
  );
}
