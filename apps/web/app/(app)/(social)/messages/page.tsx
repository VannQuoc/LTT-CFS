import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Inbox } from '@/features/messages';

export const metadata: Metadata = { title: 'Tin nhắn' };

export default function MessagesPage() {
  return (
    <Suspense>
      <Inbox />
    </Suspense>
  );
}
