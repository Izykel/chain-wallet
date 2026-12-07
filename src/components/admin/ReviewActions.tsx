import { useState } from 'react';
import { Button } from '../Button';
import { TextArea } from '../Field';
import { Modal } from '../Modal';

/** Approve / Reject buttons; rejection asks for a reason that is shown to the user. */
export function ReviewActions({
  onApprove,
  onReject,
  busy,
  approveLabel = 'Approve',
  subject,
}: {
  onApprove: () => void;
  onReject: (note: string) => Promise<boolean>;
  busy: 'approve' | 'reject' | null;
  approveLabel?: string;
  subject: string;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  return (
    <div className="row-gap row-gap--sm">
      <Button size="sm" variant="success" onClick={onApprove} loading={busy === 'approve'} disabled={!!busy}>
        {approveLabel}
      </Button>
      <Button size="sm" variant="secondary" onClick={() => { setNote(''); setOpen(true); }} disabled={!!busy}>
        Reject
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Reject ${subject}?`}
        description="The reason is sent to the user."
        size="sm"
        footer={
          <div className="row-gap">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={busy === 'reject'}
              onClick={async () => {
                if (await onReject(note.trim())) setOpen(false);
              }}
            >
              Reject
            </Button>
          </div>
        }
      >
        <TextArea label="Reason" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. The document photo is blurry. Please retake it." />
      </Modal>
    </div>
  );
}
