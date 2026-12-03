import { z } from 'zod';
import { config, defineConfigSection } from './registry.js';

export const feedConfig = defineConfigSection('feed', 'Bảng tin', {
  'feed.pageSize': config(
    z.int().min(1),
    20,
    'Số bài mỗi trang',
    'Số bài mặc định mỗi trang bảng tin.',
    ['content'],
  ),
  'feed.firstPageCacheSeconds': config(
    z.int().min(1),
    60,
    'Hạn cache bảng tin',
    'Thời gian giữ trang đầu trong cache.',
    ['content'],
    { unit: 'giây' },
  ),
  'feed.maxPageSize': config(
    z.int().min(1),
    50,
    'Giới hạn số bài mỗi trang',
    'Số bài tối đa mỗi yêu cầu bảng tin.',
    ['content'],
  ),
});
