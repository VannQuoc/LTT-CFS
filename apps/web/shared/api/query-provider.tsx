'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { P1Error } from './p1-client';

/** Lỗi 4xx là câu trả lời của server (không có quyền, không tìm thấy): không thử lại. */
function shouldRetry(failureCount: number, cause: unknown) {
  if (cause instanceof P1Error && cause.status >= 400 && cause.status < 500)
    return false;
  return failureCount < 2;
}

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        retry: shouldRetry,
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
    },
  });
}

/**
 * Bộ nhớ đệm dữ liệu cho phần app. `SessionGate` dựng lại cây con khi đổi tài khoản,
 * nên mỗi tài khoản có một QueryClient riêng và không thấy dữ liệu của người trước.
 */
export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(createQueryClient);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
