import type { Metadata } from 'next';
import { findCategory } from '@/features/admin/model/catalog';
import { SettingsCategory } from '@/features/admin/settings/settings-views';

type Props = { params: Promise<{ category: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { category } = await params;
  return { title: (findCategory(category)?.label ?? 'Cài đặt') + ' · trường' };
}

export default async function SchoolCategoryPage({ params }: Props) {
  const { category } = await params;
  return <SettingsCategory category={category} />;
}
