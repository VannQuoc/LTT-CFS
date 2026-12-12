import type { Metadata } from 'next';
import { ProfileView } from '@/features/profile';

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: '@' + decodeURIComponent((await params).handle) };
}

export default async function ProfilePage({ params }: Props) {
  return <ProfileView handle={decodeURIComponent((await params).handle)} />;
}
