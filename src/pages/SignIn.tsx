import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { TextField } from '../components/Field';
import { Icon } from '../components/Icon';
import { signIn, signInWithEmail } from '../lib/actions';
import { formatMoney } from '../lib/format';
import { CURRENT_USER_ID } from '../lib/seed';
import { useAction } from '../hooks/useAction';
import { useAppState } from '../hooks/useAppState';
import { Logo } from '../components/Logo';
import { REMOTE } from '../lib/supabase';

export default function SignIn() {
  const { users, settings } = useAppState();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const { run, pending } = useAction();
  const demo = users.find((u) => u.id === CURRENT_USER_ID) ?? users[0];
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  return (
    <main className="auth">
      <div className="auth__card">
        <div className="brand brand--center">
          <Logo size={44} />
          <span>Chain Wallet</span>
        </div>
        <h1 className="t-heading center">A calmer way to manage money.</h1>
        <p className="t-body muted center">Hold, swap and spend crypto with a card that just works.</p>

        {!REMOTE && (
          <>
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

        <div className="auth__divider" role="separator">
          <span>or sign in with email</span>
        </div>
          </>
        )}
        <form
          className="stack-12"
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await run('email', () => signInWithEmail(email, password));
            if (r.ok) navigate(from, { replace: true });
          }}
        >
          <TextField label="Email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          {REMOTE && <TextField label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
          <Button type="submit" variant={REMOTE ? 'primary' : 'secondary'} block loading={pending === 'email'}>
            Sign in
          </Button>
        </form>
        <p className="t-body muted center">
          New here?{' '}
          <Link to="/register" className="link-btn">
            Create an account{(settings.signupBonusUsd ?? 0) > 0 ? ` and get ${formatMoney(settings.signupBonusUsd)}` : ''}
          </Link>
        </p>
        {!REMOTE && <p className="t-caption muted center">Demo build: data is stored in this browser only. Wire real authentication before launch.</p>}
      </div>
    </main>
  );
}
