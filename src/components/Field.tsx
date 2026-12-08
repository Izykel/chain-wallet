import { useId, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Icon } from './Icon';

interface Wrap {
  label: string;
  hint?: ReactNode;
  error?: string;
  trailing?: ReactNode;
}

export function TextField({ label, hint, error, trailing, className = '', type, ...rest }: Wrap & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const secret = type === 'password';
  const [shown, setShown] = useState(false);
  return (
    <div className={`field ${error ? 'field--error' : ''} ${className}`}>
      <label htmlFor={id} className="field__label">
        {label}
      </label>
      <div className={`field__control ${secret ? 'field__control--reveal' : ''}`}>
        <input
          id={id}
          type={secret && shown ? 'text' : type}
          className="field__input"
          aria-invalid={!!error || undefined}
          aria-describedby={hint || error ? `${id}-hint` : undefined}
          {...(secret ? { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false } : {})}
          {...rest}
        />
        {secret && (
          <button
            type="button"
            className="field__reveal"
            aria-label={`${shown ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
            aria-pressed={shown}
            aria-controls={id}
            disabled={rest.disabled}
            onClick={() => setShown((v) => !v)}
          >
            <Icon name={shown ? 'eyeHide' : 'eyeShow'} size={20} />
          </button>
        )}
        {trailing && !secret && <div className="field__trailing">{trailing}</div>}
      </div>
      {(error || hint) && (
        <p id={`${id}-hint`} className={error ? 'field__error' : 'field__hint'}>
          {error || hint}
        </p>
      )}
    </div>
  );
}

export function TextArea({ label, hint, error, ...rest }: Wrap & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return (
    <div className={`field ${error ? 'field--error' : ''}`}>
      <label htmlFor={id} className="field__label">
        {label}
      </label>
      <textarea id={id} className="field__input field__input--area" aria-invalid={!!error || undefined} {...rest} />
      {(error || hint) && <p className={error ? 'field__error' : 'field__hint'}>{error || hint}</p>}
    </div>
  );
}

export function SelectField({ label, hint, error, children, ...rest }: Wrap & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <div className={`field ${error ? 'field--error' : ''}`}>
      <label htmlFor={id} className="field__label">
        {label}
      </label>
      <div className="field__control field__control--select">
        <select id={id} className="field__input" {...rest}>
          {children}
        </select>
      </div>
      {(error || hint) && <p className={error ? 'field__error' : 'field__hint'}>{error || hint}</p>}
    </div>
  );
}

export function Toggle({ label, description, checked, onChange, disabled }: { label: string; description?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="toggle-row">
      <div>
        <label htmlFor={id} className="toggle-row__label">
          {label}
        </label>
        {description && <p className="toggle-row__desc">{description}</p>}
      </div>
      <button
        id={id}
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        className={`switch ${checked ? 'switch--on' : ''}`}
        onClick={() => onChange(!checked)}
      >
        <span className="switch__thumb" />
      </button>
    </div>
  );
}

/** Segmented control used for tabs inside pages and modals. */
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} className={`segmented__item ${value === o.value ? 'is-active' : ''}`} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
