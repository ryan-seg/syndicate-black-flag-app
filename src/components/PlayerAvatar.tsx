import React from 'react';
import { generatePresetAvatar } from '../services/avatarFilter';
import type { PlayerPublic, ThemeId } from '../types/game';

interface PlayerAvatarProps {
  player?: Pick<PlayerPublic, 'displayName' | 'avatarUrl'> | null;
  name?: string;
  theme: ThemeId;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

const SIZE_CLASS: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'w-5 h-5',
  sm: 'w-7 h-7',
  md: 'w-9 h-9',
};

/** Compact circular player selfie with theme-matched fallback monogram. */
export const PlayerAvatar: React.FC<PlayerAvatarProps> = ({
  player,
  name,
  theme,
  size = 'sm',
  className = '',
}) => {
  const label = player?.displayName || name || '?';
  const src = player?.avatarUrl || generatePresetAvatar(label, theme);
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      className={`${SIZE_CLASS[size]} rounded-full object-cover border border-border bg-bg shrink-0 ${className}`}
    />
  );
};
