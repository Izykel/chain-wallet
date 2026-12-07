import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CharacterAvatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { Segmented, TextField } from '../components/Field';
import { Icon } from '../components/Icon';
import { lookupReferrer, registerUser } from '../lib/actions';
import { REMOTE } from '../lib/supabase';
import { formatMoney } from '../lib/format';
import { useAction } from '../hooks/useAction';
import { useAppState } from '../hooks/useAppState';
import type { Gender } from '../types';
import { Logo } from '../components/Logo';

export default function Register() {
  const { settings } = useAppState();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { run, pending } = useAction();
  const [form, setForm] = useState({ name: '', email: '', password: '', code: (params.get('ref') ?? '').toUpperCase() });
  const [confirmSent, setConfirmSent] = useState('');
  // undefined = still checking the code, null = no such code
  const [referrer, setReferrer] = useState<string | null | undefined>(null);
  const [gender, setGender] = useState<Gender | ''>('');
  const [touched, setTouched] = useState(false);
  const bonus = settings.signupBonusUsd ?? 0;
  useEffect(() => {
    const code = form.code.trim();
    if (!code) return setReferrer(null);
    setReferrer(undefined);
    let live = true;
    const t = setTimeout(async () => {
      const name = await lookupReferrer(code);
      if (live) setReferrer(name ?? null);
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [form.code]);

  const errors = {
    name: form.name.trim().length < 2 ? 'Enter your full name.' : undefined,
    email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim()) ? undefined : 'Enter a valid email address.',
    gender: gender ? undefined : 'Choose one. It sets your profile character, and you can upload a photo later.',
    password: REMOTE && form.password.length < 8 ? 'Use at least 8 characters.' : undefined,
    code: form.code.trim() && referrer === null ? 'That code isn’t valid. Check it, or leave this empty.' : form.code.trim() && referrer === undefined ? 'Checking the code…' : undefined,
  };

  const submit = async () => {
    setTouched(true);
    if (errors.name || errors.email || errors.gender || errors.password || errors.code) return;
    const r = await run('register', () => registerUser({ name: form.name, email: form.email, password: form.password, gender: gender || undefined, referralCode: form.code || undefined }));
    if (!r.ok) return;
    if (r.data?.needsConfirmation) setConfirmSent(form.email.trim().toLowerCase());
    else navigate('/', { replace: true });
  };

  if (confirmSent) {
    return (
      <main className="auth">
        <div className="auth__card stack-16">
          <span className="big-icon big-icon--info">
            <Icon name="bell" size={28} />
          </span>
          <h1 className="t-heading center">Check your email</h1>
          <p className="t-body muted center">
            We sent a confirmation link to <strong>{confirmSent}</strong>. Open it to finish creating your account, then sign in.
          </p>
          <Link to="/signin" className="btn btn--primary btn--lg btn--block">
            Go to sign in
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="auth">
      <form className="auth__card" onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
        <div className="brand brand--center">
          <Logo size={44} />
          <span>Chain Wallet</span>
        </div>
        <h1 className="t-heading center">Create your account</h1>
        {bonus > 0 && (
          <div className="bonus-banner">
            <Icon name="gift" size={22} />
            <p>
              <strong>Get {formatMoney(bonus)} free</strong> in your wallet when you sign up.
            </p>
          </div>
        )}
        <TextField label="Full name" autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={touched ? errors.name : undefined} />
        <TextField label="Email" type="email" autoComplete="email" inputMode="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} error={touched ? errors.email : undefined} />
        {REMOTE && (
          <TextField label="Password" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} error={touched ? errors.password : undefined} hint="At least 8 characters." />
        )}
        <div className="gender-pick">
          <p className="field__label" id="gender-label">
            Profile character
          </p>
          <div className="gender-pick__row">
            <span className="gender-pick__preview">{gender ? <CharacterAvatar gender={gender} size={56} /> : <span className="gender-pick__empty" aria-hidden>?</span>}</span>
            <Segmented
              label="Profile character"
              value={gender as Gender}
              onChange={setGender}
              options={[
                { value: 'male', label: 'Male' },
                { value: 'female', label: 'Female' },
              ]}
            />
          </div>
          {touched && errors.gender && <p className="field__error">{errors.gender}</p>}
        </div>
        <TextField
          label="Referral code (optional)"
          autoComplete="off"
          value={form.code}
          onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
          error={touched || form.code.length >= 6 ? errors.code : undefined}
          hint={referrer ? `Invited by ${referrer}` : 'Got a code from a friend? Enter it here.'}
        />
        <Button type="submit" block size="lg" loading={pending === 'register'}>
          Create account{bonus > 0 ? ` · get ${formatMoney(bonus)}` : ''}
        </Button>
        <p className="t-body muted center">
          Already have an account?{' '}
          <Link to="/signin" className="link-btn">
            Sign in
          </Link>
        </p>
        {!REMOTE && <p className="t-caption muted center">Demo build: accounts are stored in this browser only and have no password yet.</p>}
      </form>
    </main>
  );
}
