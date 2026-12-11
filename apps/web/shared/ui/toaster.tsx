'use client';

import { Toaster as Sonner } from 'sonner';

/** Toast dùng Sonner nhưng tự style bằng token (Plan 2 §5), không dùng giao diện mặc định. */
export function Toaster() {
  return (
    <Sonner
      position="bottom-center"
      offset={{ bottom: 'calc(80px + env(safe-area-inset-bottom))' }}
      mobileOffset={{ bottom: 'calc(80px + env(safe-area-inset-bottom))' }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast: 'app-toast',
          error: 'app-toast is-error',
          actionButton: 'toast-action',
          title: 'toast-title',
        },
      }}
    />
  );
}
