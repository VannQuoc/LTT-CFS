import type { Metadata } from 'next';
import { CampusPlacesAdmin } from '@/features/campus';

export const metadata: Metadata = { title: 'Quán và bản đồ' };

export default async function SchoolPlacesPage({
  params,
}: {
  params: Promise<{ schoolId: string }>;
}) {
  const { schoolId } = await params;
  return <CampusPlacesAdmin schoolId={schoolId} />;
}
