import type { Metadata } from 'next';
import { StoryViewer } from '@/features/stories';

export const metadata: Metadata = { title: 'Story' };

export default async function StoryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // Đổi tác giả thì dựng lại trình xem để vị trí và tiến trình bắt đầu lại.
  return <StoryViewer key={id} authorId={decodeURIComponent(id)} />;
}
