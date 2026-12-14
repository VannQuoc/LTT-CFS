import type { Metadata } from 'next';
import { ChatThread } from '@/features/messages';

export const metadata: Metadata = { title: 'Tin nhắn' };

export default async function ChatPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ChatThread id={id} />;
}
