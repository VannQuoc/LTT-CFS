import type { Metadata } from 'next';
import { MeMenu } from '@/features/profile';

export const metadata: Metadata = { title: 'Tôi' };

export default function MePage() {
  return <MeMenu />;
}
