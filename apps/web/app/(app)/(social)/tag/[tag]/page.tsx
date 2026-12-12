import type { Metadata } from 'next';
import { HashtagFeed } from '@/features/feed';

type Props = { params: Promise<{ tag: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: '#' + decodeURIComponent((await params).tag) };
}

export default async function TagPage({ params }: Props) {
  return <HashtagFeed tag={decodeURIComponent((await params).tag)} />;
}
