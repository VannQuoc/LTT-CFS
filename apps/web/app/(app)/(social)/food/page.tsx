import type { Metadata } from 'next';
import { PlaceList } from '@/features/campus';

export const metadata: Metadata = { title: 'Ăn gì quanh trường' };

export default function FoodPage() {
  return <PlaceList />;
}
