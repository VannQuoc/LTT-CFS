'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { failureMessage } from './messages';
import { getSession, tokenSessionId } from './session';
import { authClient, sessionSync } from './session-runtime';

/** Thu hồi phiên đang dùng rồi về trang đăng nhập; dùng chung cho menu và mục Tôi. */
export function useSignOut() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function signOut() {
    const session = getSession();
    if (!session) return;
    const id = tokenSessionId(session.accessToken);
    if (!id) {
      setError('Chưa xác định được phiên này. Tải lại trang rồi thử lại.');
      return;
    }
    setPending(true);
    setError('');
    const result = await authClient.revokeSession(session.accessToken, id);
    setPending(false);
    if (!result.ok && result.failure.code !== 'identity.session_not_found') {
      setError(failureMessage(result.failure));
      return;
    }
    if (tokenSessionId(getSession()?.accessToken ?? '') === id) {
      sessionSync().signOut();
      router.replace('/login');
    }
  }

  return { signOut, pending, error };
}
