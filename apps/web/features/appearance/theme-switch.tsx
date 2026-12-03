'use client';

import { MoonIcon, SunIcon } from '@phosphor-icons/react';
import { useSyncExternalStore } from 'react';
import { useAppearance } from './appearance-provider';

const darkPreference = '(prefers-color-scheme: dark)';

function subscribe(callback: () => void) {
  const media = window.matchMedia(darkPreference);
  media.addEventListener('change', callback);
  return () => media.removeEventListener('change', callback);
}

export function ThemeSwitch() {
  const { appearance, status, save } = useAppearance();
  const systemDark = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(darkPreference).matches,
    () => false,
  );
  const dark =
    appearance.mode === 'dark' || (appearance.mode === 'system' && systemDark);
  const label = dark ? 'Đổi sang giao diện sáng' : 'Đổi sang giao diện tối';
  return (
    <button
      className="icon-control"
      type="button"
      aria-label={label}
      title={label}
      disabled={status === 'loading' || status === 'error'}
      onClick={() => save({ ...appearance, mode: dark ? 'light' : 'dark' })}
    >
      {dark ? (
        <SunIcon size={20} aria-hidden="true" />
      ) : (
        <MoonIcon size={20} aria-hidden="true" />
      )}
    </button>
  );
}
