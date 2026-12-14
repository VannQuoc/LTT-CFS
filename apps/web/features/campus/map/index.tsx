'use client';

import dynamic from 'next/dynamic';
import { Skeleton } from '@/shared/ui';

export { basemapReady, type MapPlace } from './basemap-style';
export type { CampusMapProps } from './campus-map';

/**
 * MapLibre và PMTiles nặng nên chỉ tải khi màn hình thật sự hiện bản đồ, và
 * không render phía server (cần WebGL).
 */
export const CampusMap = dynamic(() => import('./campus-map'), {
  ssr: false,
  loading: () => <Skeleton className="campus-map-skeleton" />,
});
