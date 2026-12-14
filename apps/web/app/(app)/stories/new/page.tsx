import type { Metadata } from 'next';
import { StoryComposer } from '@/features/stories';

export const metadata: Metadata = { title: 'Tạo story' };

export default function NewStoryPage() {
  return <StoryComposer />;
}
