import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CharacterAvatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { Segmented, TextField } from '../components/Field';
import { Icon } from '../components/Icon';
import { referrerFor, registerUser } from '../lib/actions';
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
  const [form, setForm] = useState({ name: '', email: '', code: (params.get('ref') ?? '').toUpperCase() });
  const [gender, setGender] = useState<Gender | ''>('');
  const [touched, setTouched] = useState(false);
  const bonus = settings.signupBonusUsd ?? 0;
  const referrer = referrerFor(form.code);

  const errors = {
    name: form.name.trim().length < 2 ? 'Enter your full name.' : undefined,
    email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim()) ? undefined : 'Enter a valid email address.',
    gender: gender ? undefined : 'Choose one. It sets your profile character, and you can upload a photo later.',
    code: form.code.trim() && !referrer ? 'That code isn’t valid. Check it, or leave this empty.' : undefined,
  };

  const submit = async () => {
    setTouched(true);
    if (errors.name || errors.email || errors.gender || errors.code) return;
    const r = await run('register', () => registerUser({ name: form.name, email: form.email, gender: gender || undefined, referralCode: form.code || undefined }));
    if (r.ok) navigate('/', { replace: true });
  };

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
          hint={referrer ? `Invited by ${referrer.name.split(' ')[0]}` : 'Got a code from a friend? Enter it here.'}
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
        <p className="t-caption muted center">Demo build: accounts are stored in this browser only and have no password yet.</p>
      </form>
    </main>
  );
}
