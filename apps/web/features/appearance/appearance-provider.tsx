'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  getSession,
  tokenSessionId,
  tokenSubject,
  useSession,
} from '@/features/auth';
import { gatewayFetch } from '@/shared/api/gateway-fetch';
import { createPreferencesClient } from './api/preferences-client';
import {
  appearanceStorageKey,
  guestAppearanceKey,
  readCachedAppearance,
  readGuestAppearance,
  writeAppearanceCache,
} from './model/cache';
import { appearanceAttributes } from './model/preferences';
import type { Appearance } from './model/preferences';

const client = createPreferencesClient(
  gatewayFetch,
  () => getSession()?.accessToken,
);

type State = {
  appearance: Appearance;
  owner: string | null;
  status: 'ready' | 'loading' | 'saving' | 'error';
};

type AppearanceControls = {
  appearance: Appearance;
  status: State['status'];
  save: (appearance: Appearance) => void;
  retry: () => void;
};

const AppearanceContext = createContext<AppearanceControls | null>(null);

function sessionOwner(token: string | undefined) {
  return token ? tokenSubject(token) + '/' + tokenSessionId(token) : null;
}

function applyAppearance(value: Appearance) {
  for (const [name, choice] of Object.entries(appearanceAttributes(value))) {
    document.documentElement.setAttribute(name, choice);
  }
}

function persist(value: Appearance, owner: string | null) {
  writeAppearanceCache(value, owner === null ? 'guest' : 'account', {
    storage: { setItem: (key, value) => localStorage.setItem(key, value) },
    setCookie: (value) => {
      document.cookie = value;
    },
    secure: window.location.protocol === 'https:',
  });
}

export function AppearanceProvider({
  initial,
  children,
}: {
  initial: Appearance;
  children: ReactNode;
}) {
  const owner = sessionOwner(useSession()?.accessToken);
  const [state, setState] = useState<State>({
    appearance: initial,
    owner: null,
    status: 'ready',
  });
  const [attempt, setAttempt] = useState(0);
  const [saveError, setSaveError] = useState(false);
  const previousOwner = useRef<string | null>(null);
  const pendingSave = useRef<AbortController | undefined>(undefined);
  const queuedAppearance = useRef<Appearance | undefined>(undefined);
  const synchronizeAfterSave = useRef(false);

  useEffect(() => {
    if (owner === null) {
      if (previousOwner.current !== null) {
        const guest = readGuestAppearance(() =>
          localStorage.getItem(guestAppearanceKey),
        );
        applyAppearance(guest);
        persist(guest, null);
        setState({ appearance: guest, owner: null, status: 'ready' });
      }
      previousOwner.current = null;
      return;
    }

    previousOwner.current = owner;
    if (pendingSave.current) {
      synchronizeAfterSave.current = true;
      return;
    }
    const controller = new AbortController();
    setState((previous) => ({ ...previous, owner, status: 'loading' }));
    void client.read(controller.signal).then(
      (appearance) => {
        if (
          controller.signal.aborted ||
          sessionOwner(getSession()?.accessToken) !== owner
        )
          return;
        applyAppearance(appearance);
        persist(appearance, owner);
        setState({ appearance, owner, status: 'ready' });
      },
      () => {
        if (
          controller.signal.aborted ||
          sessionOwner(getSession()?.accessToken) !== owner
        )
          return;
        setState((previous) => ({ ...previous, status: 'error' }));
      },
    );
    return () => controller.abort();
  }, [attempt, owner]);

  useEffect(() => {
    setSaveError(false);
    return () => {
      pendingSave.current?.abort();
      pendingSave.current = undefined;
      queuedAppearance.current = undefined;
      synchronizeAfterSave.current = false;
    };
  }, [owner]);

  useEffect(() => {
    function refreshAccount() {
      if (owner === null) return;
      if (pendingSave.current) synchronizeAfterSave.current = true;
      else setAttempt((previous) => previous + 1);
    }

    function sync(event: StorageEvent) {
      if (event.key !== appearanceStorageKey) return;
      const cached = readCachedAppearance(event.newValue);
      if (owner === null && cached?.audience === 'guest') {
        applyAppearance(cached.appearance);
        setState({ appearance: cached.appearance, owner, status: 'ready' });
      } else if (owner !== null && cached?.audience === 'account') {
        // Một tab khác đã ghi. Đọc lại ở máy chủ bằng đúng phiên của tab này.
        refreshAccount();
      }
    }
    window.addEventListener('storage', sync);
    window.addEventListener('focus', refreshAccount);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('focus', refreshAccount);
    };
  }, [owner]);

  useEffect(() => {
    if (!saveError) return;
    const timer = window.setTimeout(() => setSaveError(false), 4000);
    return () => window.clearTimeout(timer);
  }, [saveError]);

  async function save(appearance: Appearance) {
    if (
      state.owner !== owner ||
      state.status === 'loading' ||
      state.status === 'error'
    )
      return;
    setSaveError(false);
    applyAppearance(appearance);
    if (owner === null) {
      persist(appearance, owner);
      setState({ appearance, owner, status: 'ready' });
      return;
    }

    setState({ appearance, owner, status: 'saving' });
    if (pendingSave.current) {
      queuedAppearance.current = appearance;
      return;
    }

    let before = state.appearance;
    let next: Appearance | undefined = appearance;
    const controller = new AbortController();
    pendingSave.current = controller;
    const isCurrent = () =>
      !controller.signal.aborted &&
      sessionOwner(getSession()?.accessToken) === owner;

    try {
      while (next) {
        const saved = await client.save(next, controller.signal);
        if (!isCurrent()) return;
        before = saved;
        persist(saved, owner);
        next = queuedAppearance.current;
        queuedAppearance.current = undefined;
      }
      applyAppearance(before);
      setState({ appearance: before, owner, status: 'ready' });
    } catch {
      if (!isCurrent()) return;
      applyAppearance(before);
      setState({ appearance: before, owner, status: 'ready' });
      setSaveError(true);
    } finally {
      if (pendingSave.current === controller) {
        pendingSave.current = undefined;
        queuedAppearance.current = undefined;
        if (synchronizeAfterSave.current) {
          synchronizeAfterSave.current = false;
          setAttempt((previous) => previous + 1);
        }
      }
    }
  }

  return (
    <AppearanceContext.Provider
      value={{
        appearance: state.appearance,
        status: state.owner === owner ? state.status : 'loading',
        save: (appearance) => void save(appearance),
        retry: () => setAttempt((previous) => previous + 1),
      }}
    >
      {children}
      {saveError && (
        <p className="toast" role="status">
          Chưa lưu được giao diện. Đã khôi phục lựa chọn trước.
        </p>
      )}
    </AppearanceContext.Provider>
  );
}

export function useAppearance() {
  const context = useContext(AppearanceContext);
  if (!context) throw new Error('Thiếu AppearanceProvider');
  return context;
}
