import { useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/Button';
import { SelectField, TextField } from '../components/Field';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { submitKyc, type KycInput } from '../lib/actions';
import { useAction } from '../hooks/useAction';
import { useAppState, useUser } from '../hooks/useAppState';
import type { DocType } from '../types';
import { REMOTE } from '../lib/supabase';

const COUNTRIES = ['Nigeria', 'Ghana', 'Kenya', 'South Africa', 'United Kingdom', 'United States', 'Canada', 'Germany', 'France', 'Other'];
const MAX_FILE = 8 * 1024 * 1024;
const FILE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'];

export default function Verify() {
  const user = useUser();
  const { kyc } = useAppState();
  const navigate = useNavigate();
  const { run, pending } = useAction();
  const latest = kyc.find((k) => k.userId === user.id);
  const [step, setStep] = useState(1);
  const [touched, setTouched] = useState(false);
  const [form, setForm] = useState<KycInput>({ fullName: '', dob: '', country: 'Nigeria', address: '', docType: 'national_id', docNumber: '', docFileName: '', selfieFileName: '' });
  const set = (k: keyof KycInput) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });
  const [fileError, setFileError] = useState<string | undefined>();

  const onFile = (k: 'docFileName' | 'selfieFileName') => (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > MAX_FILE) return setFileError('Files must be under 8 MB.');
    if (!FILE_TYPES.includes(f.type)) return setFileError('Upload a photo (JPG, PNG, WebP, HEIC) or PDF.');
    setFileError(undefined);
    setForm((s) => ({ ...s, [k]: f.name, [k === 'docFileName' ? 'docFile' : 'selfieFile']: f }));
  };

  const age = form.dob ? (Date.now() - new Date(form.dob).getTime()) / (365.25 * 86_400_000) : 0;
  const e1 = {
    fullName: form.fullName.trim().split(/\s+/).length < 2 ? 'Enter your full legal name (first and last).' : undefined,
    dob: !form.dob ? 'Enter your date of birth.' : age < 18 ? 'You must be 18 or older.' : undefined,
    address: form.address.trim().length < 8 ? 'Enter your residential address.' : undefined,
  };
  const e2 = {
    docNumber: form.docNumber.trim().length < 5 ? 'Enter the document number.' : undefined,
    docFileName: !form.docFileName ? 'Upload a photo of your document.' : undefined,
    selfieFileName: !form.selfieFileName ? 'Upload a selfie holding your document.' : undefined,
  };

  const next = () => {
    setTouched(true);
    if (Object.values(e1).some(Boolean)) return;
    setTouched(false);
    setStep(2);
  };
  const submit = async () => {
    setTouched(true);
    if (Object.values(e2).some(Boolean)) return;
    const r = await run('kyc', () => submitKyc(user.id, form));
    if (r.ok) setStep(3);
  };

  if (user.kyc === 'verified' || user.kyc === 'pending' || step === 3) {
    const verified = user.kyc === 'verified';
    return (
      <div>
        <PageHeader title="Identity verification" back />
        <div className="panel center stack-16 narrow">
          <span className={`big-icon ${verified ? 'big-icon--positive' : 'big-icon--warning'}`}>
            <Icon name={verified ? 'check' : 'clock'} size={32} />
          </span>
          <h2 className="t-section">{verified ? 'You’re verified' : 'Verification under review'}</h2>
          <p className="t-body muted">{verified ? 'You can send and withdraw any amount.' : 'Our team is reviewing your documents. We’ll notify you as soon as it’s done, usually within 24 hours.'}</p>
          {latest && (
            <div>
              <StatusBadge status={latest.status} />
            </div>
          )}
          <Button onClick={() => navigate(verified ? '/withdraw' : '/')}>{verified ? 'Go to withdraw' : 'Back to home'}</Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Verify your identity" subtitle="Needed to send or withdraw more than $4,999. Takes about 2 minutes." back />
      {user.kyc === 'rejected' && latest?.note && (
        <div className="callout callout--negative mb-20">
          <Icon name="alert" size={20} />
          <p className="t-caption">Your last submission was rejected: {latest.note}</p>
        </div>
      )}
      <div className="panel narrow">
        <ol className="steps mb-20" aria-label="Verification steps">
          <li className={step === 1 ? 'is-current' : 'is-done'}>Personal details</li>
          <li className={step === 2 ? 'is-current' : ''}>Documents</li>
          <li>Review</li>
        </ol>
        {step === 1 ? (
          <form className="stack-16" onSubmit={(e) => { e.preventDefault(); next(); }}>
            <TextField label="Full legal name" value={form.fullName} onChange={set('fullName')} autoComplete="name" error={touched ? e1.fullName : undefined} />
            <TextField label="Date of birth" type="date" value={form.dob} onChange={set('dob')} autoComplete="bday" error={touched ? e1.dob : undefined} max={new Date().toISOString().slice(0, 10)} />
            <SelectField label="Country of residence" value={form.country} onChange={set('country')}>
              {COUNTRIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </SelectField>
            <TextField label="Residential address" value={form.address} onChange={set('address')} autoComplete="street-address" error={touched ? e1.address : undefined} />
            <Button type="submit" block size="lg">
              Continue
            </Button>
          </form>
        ) : (
          <form className="stack-16" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <SelectField label="Document type" value={form.docType} onChange={(e) => setForm({ ...form, docType: e.target.value as DocType })}>
              <option value="national_id">National ID card</option>
              <option value="passport">International passport</option>
              <option value="drivers_license">Driver’s licence</option>
            </SelectField>
            <TextField label="Document number" value={form.docNumber} onChange={set('docNumber')} autoComplete="off" error={touched ? e2.docNumber : undefined} />
            <FileInput label="Photo of document" fileName={form.docFileName} onChange={onFile('docFileName')} error={touched ? e2.docFileName : undefined} />
            <FileInput label="Selfie holding your document" fileName={form.selfieFileName} onChange={onFile('selfieFileName')} error={touched ? e2.selfieFileName : undefined} />
            {fileError && <p className="field__error">{fileError}</p>}
            <p className="t-caption muted">
              {REMOTE
                ? 'Your files are stored privately and only our verification team can open them. They’re deleted 5 days after your verification is reviewed.'
                : 'Demo mode: only file names are stored.'}
            </p>
            <div className="row-gap">
              <Button variant="secondary" onClick={() => setStep(1)}>
                Back
              </Button>
              <Button type="submit" loading={pending === 'kyc'}>
                Submit for review
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function FileInput({ label, fileName, onChange, error }: { label: string; fileName?: string; onChange: (e: ChangeEvent<HTMLInputElement>) => void; error?: string }) {
  return (
    <div className={`field ${error ? 'field--error' : ''}`}>
      <span className="field__label">{label}</span>
      <label className={`upload ${fileName ? 'upload--done' : ''}`}>
        <input type="file" accept={FILE_TYPES.join(',')} onChange={onChange} className="sr-only" />
        <Icon name={fileName ? 'check' : 'upload'} size={22} />
        <span className="t-label">{fileName || 'Choose file'}</span>
        <span className="t-caption muted">JPG, PNG, HEIC or PDF · max 8 MB</span>
      </label>
      {error && <p className="field__error">{error}</p>}
    </div>
  );
}
