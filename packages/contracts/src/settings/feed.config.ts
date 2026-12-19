import { z } from 'zod';
import { config, defineConfigSection } from './registry.js';

export const feedConfig = defineConfigSection('feed', 'Bảng tin', {
  'feed.followingAuthorsLimit': config(
    z.int().min(1).max(40000),
    10000,
    'Số tác giả trong bảng tin theo dõi',
    'Giới hạn tập tài khoản theo dõi và bạn bè dùng trong một truy vấn bảng tin.',
    ['community'],
  ),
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
