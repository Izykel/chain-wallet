import { useId } from 'react';
import portrait from '../assets/portrait.png';
import type { Gender, User } from '../types';

type AvatarUser = Pick<User, 'name' | 'avatar' | 'gender'>;

/**
 * Profile picture: the user's uploaded photo if they set one, otherwise a male or female
 * character based on what they chose at sign-up, otherwise their initials.
 */
export function Avatar({ user, size = 44 }: { user: AvatarUser; size?: number }) {
  if (user.avatar === 'portrait') {
    return <img className="avatar" src={portrait} width={size} height={size} alt="" />;
  }
  if (user.avatar?.startsWith('data:image/')) {
    return <img className="avatar" src={user.avatar} width={size} height={size} alt="" />;
  }
  if (user.gender) return <CharacterAvatar gender={user.gender} size={size} />;
  const initials = user.name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <span className="avatar avatar--initials" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden>
      {initials}
    </span>
  );
}

const SKIN = '#F4D2B8';
const SKIN_SHADE = '#E6B796';

/** Original flat character illustrations in the app's palette (64×64 grid). */
export function CharacterAvatar({ gender, size = 44 }: { gender: Gender; size?: number }) {
  const clip = useId();
  const female = gender === 'female';
  // Light skin; brown hair for the man, honey-blonde for the woman.
  const HAIR = female ? '#C8924A' : '#6B4429';
  return (
    <svg className="avatar" width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <defs>
        <clipPath id={clip}>
          <circle cx="32" cy="32" r="32" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect width="64" height="64" fill={female ? '#F1ECFF' : '#E9EEFF'} />
        {/* hair behind the head (female) */}
        {female && <path d="M17.5 31c0-12 6.5-19.5 14.5-19.5S46.5 19 46.5 31v15c-3.5 2.2-8 3.2-14.5 3.2S21 48.2 17.5 46z" fill={HAIR} />}
        {/* shoulders */}
        <path d="M8 64c0-12.5 10.7-21 24-21s24 8.5 24 21z" fill={female ? '#7B5CE0' : '#4D5BE6'} />
        {female ? (
          <path d="M25.5 44.2c1.6 3.6 4 5.3 6.5 5.3s4.9-1.7 6.5-5.3" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
        ) : (
          <path d="M26.5 44l5.5 6.5 5.5-6.5" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" />
        )}
        {/* neck */}
        <rect x="27" y="35" width="10" height="11" rx="4" fill={SKIN_SHADE} />
        {/* ears */}
        <circle cx="20.6" cy="28.5" r="2.6" fill={SKIN_SHADE} />
        <circle cx="43.4" cy="28.5" r="2.6" fill={SKIN_SHADE} />
        {female && (
          <>
            <circle cx="20.4" cy="32.2" r="1.3" fill="#F2B84B" />
            <circle cx="43.6" cy="32.2" r="1.3" fill="#F2B84B" />
          </>
        )}
        {/* face */}
        <ellipse cx="32" cy="27.5" rx="11.2" ry="12.6" fill={SKIN} />
        {/* hair on top */}
        {female ? (
          <path d="M20.6 27.5C21 18 25.8 13.5 32 13.5c6.4 0 11 4.6 11.4 14-4.6-1.2-9.4-4.3-12.3-8.6-2 4.4-5.6 7.4-10.5 8.6z" fill={HAIR} />
        ) : (
          <path d="M20.8 26.5c0-9 5-14 11.2-14s11.2 5 11.2 14c-1.3-3.7-3.6-6.2-6.4-7.2-3.3 1.8-9.2 2.6-16 7.2z" fill={HAIR} />
        )}
        {/* eyes & smile */}
        <circle cx="27.8" cy="28.6" r="1.3" fill="#2A1E18" />
        <circle cx="36.2" cy="28.6" r="1.3" fill="#2A1E18" />
        <path d="M28.6 33.6c2 1.7 4.8 1.7 6.8 0" fill="none" stroke="#B05E4A" strokeWidth="1.4" strokeLinecap="round" />
        {female && <path d="M25.6 34.2h.01M38.4 34.2h.01" stroke="#E08A8A" strokeWidth="2.6" strokeLinecap="round" opacity="0.55" />}
      </g>
    </svg>
  );
}
