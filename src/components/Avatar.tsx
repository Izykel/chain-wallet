import portrait from '../assets/portrait.png';
import type { User } from '../types';

export function Avatar({ user, size = 44 }: { user: Pick<User, 'name' | 'avatar'>; size?: number }) {
  if (user.avatar === 'portrait') {
    return <img className="avatar" src={portrait} width={size} height={size} alt="" />;
  }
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
