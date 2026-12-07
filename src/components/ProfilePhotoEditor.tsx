import { useRef, useState } from 'react';
import { updateAvatar } from '../lib/actions';
import { squareThumbnail } from '../lib/image';
import { useAction } from '../hooks/useAction';
import { useToast } from '../hooks/useToast';
import type { Gender, User } from '../types';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { Segmented } from './Field';
import { Icon } from './Icon';

/** Upload a photo, or go back to the male/female character picked at sign-up. */
export function ProfilePhotoEditor({ user }: { user: User }) {
  const input = useRef<HTMLInputElement>(null);
  const { run, pending } = useAction();
  const toast = useToast();
  const [processing, setProcessing] = useState(false);
  const hasPhoto = !!user.avatar;

  const onFile = async (file?: File) => {
    if (!file) return;
    setProcessing(true);
    try {
      const dataUrl = await squareThumbnail(file);
      await run('photo', () => updateAvatar(user.id, { avatar: dataUrl }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'That image couldn’t be used.');
    } finally {
      setProcessing(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div className="photo-editor">
      <Avatar user={user} size={72} />
      <div className="photo-editor__actions">
        <div className="row-gap row-gap--sm">
          <Button size="sm" variant="secondary" loading={processing || pending === 'photo'} onClick={() => input.current?.click()} icon={<Icon name="upload" size={16} />}>
            {hasPhoto ? 'Change photo' : 'Upload photo'}
          </Button>
          {hasPhoto && (
            <Button size="sm" variant="ghost" loading={pending === 'reset'} onClick={() => run('reset', () => updateAvatar(user.id, { avatar: null }))}>
              Use character
            </Button>
          )}
        </div>
        {!hasPhoto && (
          <Segmented
            label="Profile character"
            value={(user.gender ?? '') as Gender}
            onChange={(g) => run('gender', () => updateAvatar(user.id, { gender: g }))}
            options={[
              { value: 'male', label: 'Male' },
              { value: 'female', label: 'Female' },
            ]}
          />
        )}
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      </div>
    </div>
  );
}
