import type { Metadata } from 'next';
import { PostThread } from '@/features/thread';

export const metadata: Metadata = { title: 'Bài viết' };

export default async function PostPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PostThread id={id} />;
}
