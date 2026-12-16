import React from 'react';
import { resolveMediaUrl } from '../lib/api';

interface AvatarProps {
  name: string;
  src?: string | null;
  online?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const SIZE_MAP = {
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
};

export const Avatar: React.FC<AvatarProps> = ({ name, src, online, size = 'md' }) => {
  const initials = (name || 'CX')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0].toUpperCase())
    .join('');

  return (
    <div className={`relative inline-flex shrink-0 ${SIZE_MAP[size]}`}>
      {src ? (
        <img
          src={resolveMediaUrl(src)}
          alt={name}
          className="w-full h-full rounded-full object-cover ring-2 ring-white/10"
        />
      ) : (
        <div className="w-full h-full rounded-full bg-gradient-to-br from-brand-500 to-accent-500 flex items-center justify-center font-semibold text-white shadow-sm">
          {initials}
        </div>
      )}
      {online !== undefined && (
        <span
          className={`absolute bottom-0 right-0 block w-3 h-3 rounded-full ring-2 ring-white dark:ring-zinc-950 ${
            online ? 'bg-emerald-500' : 'bg-zinc-400'
          }`}
        />
      )}
    </div>
  );
};
