import type { Metadata } from 'next';
import { ExploreView } from '@/features/explore';

export const metadata: Metadata = { title: 'Khám phá' };

export default function ExplorePage() {
  return <ExploreView />;
}
