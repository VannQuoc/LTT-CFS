'use client';

import { MoonIcon, SunIcon } from '@phosphor-icons/react';
import { useEffect, useSyncExternalStore } from 'react';

const themeKey = 'ltt-theme';
const changeEvent = 'ltt-theme-change';
const darkPreference = '(prefers-color-scheme: dark)';

function storedTheme() {
  try {
    const value = localStorage.getItem(themeKey);
    if (value === 'light' || value === 'dark') return value;
  } catch {
    return undefined;
  }
  return undefined;
}

function subscribe(callback: () => void) {
  const media = window.matchMedia(darkPreference);
  media.addEventListener('change', callback);
  window.addEventListener(changeEvent, callback);
  window.addEventListener('storage', callback);
  return () => {
    media.removeEventListener('change', callback);
    window.removeEventListener(changeEvent, callback);
    window.removeEventListener('storage', callback);
  };
}

function getDark() {
  const selected = storedTheme() ?? document.documentElement.dataset.theme;
  return selected
    ? selected === 'dark'
    : window.matchMedia(darkPreference).matches;
}

export function ThemeSwitch() {
  const dark = useSyncExternalStore(subscribe, getDark, () => false);
  useEffect(() => {
    const apply = () => {
      const selected = storedTheme();
      if (selected) document.documentElement.dataset.theme = selected;
    };
    apply();
    return subscribe(apply);
  }, []);

  function toggle() {
    const next = dark ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(themeKey, next);
    } catch {
      /* Giữ lựa chọn trong trang hiện tại. */
    }
    window.dispatchEvent(new Event(changeEvent));
  }

  const label = dark ? 'Đổi sang giao diện sáng' : 'Đổi sang giao diện tối';
  return (
    <button
      className="icon-control"
      type="button"
      aria-label={label}
      title={label}
      onClick={toggle}
    >
      {dark ? (
        <SunIcon size={20} aria-hidden="true" />
      ) : (
        <MoonIcon size={20} aria-hidden="true" />
      )}
    </button>
  );
}
