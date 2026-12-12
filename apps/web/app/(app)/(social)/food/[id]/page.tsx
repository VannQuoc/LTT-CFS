import type { Metadata } from 'next';
import { PlaceDetail } from '@/features/campus';

export const metadata: Metadata = { title: 'Quán' };

export default async function PlacePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PlaceDetail id={id} />;
}
