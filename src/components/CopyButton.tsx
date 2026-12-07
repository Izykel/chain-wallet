import { useToast } from '../hooks/useToast';
import { Icon } from './Icon';

export function CopyButton({ value, label = 'Copy', what = 'Copied to clipboard' }: { value: string; label?: string; what?: string }) {
  const toast = useToast();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(what);
    } catch {
      toast.error('Couldn’t copy. Select the text and copy it manually.');
    }
  };
  return (
    <button className="icon-btn icon-btn--soft" onClick={copy} aria-label={label} title={label}>
      <Icon name="copy" size={20} />
    </button>
  );
}
