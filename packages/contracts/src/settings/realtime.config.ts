import { z } from 'zod';
import { config, defineConfigSection } from './registry.js';

export const realtimeConfig = defineConfigSection('realtime', 'Realtime', {
  'realtime.heartbeatSeconds': config(
    z.int().min(1),
    25,
    'Nhịp heartbeat',
    'Khoảng thời gian gửi heartbeat.',
    ['realtime'],
    { unit: 'giây' },
  ),
  'realtime.presence.maxSubscriptions': config(
    z.int().min(1),
    50,
    'Số theo dõi online',
    'Số người được theo dõi trên mỗi kết nối.',
    ['realtime'],
  ),
  'realtime.presence.offlineDelaySeconds': config(
    z.int().min(1),
    30,
    'Chờ báo offline',
    'Thời gian chờ trước khi phát trạng thái offline.',
    ['realtime'],
    { unit: 'giây' },
  ),
  'realtime.presence.batchSeconds': config(
    z.int().min(1),
    1,
    'Cửa sổ gộp presence',
    'Khoảng thời gian gộp cập nhật hiện diện.',
    ['realtime'],
    { unit: 'giây' },
  ),
  'realtime.maxFrameKB': config(
    z.int().min(1).max(16),
    16,
    'Kích thước gói client',
    'Kích thước tối đa của gói tin nhận từ client.',
    ['realtime'],
    { unit: 'KB' },
  ),
  'realtime.maxFramesPerSecond': config(
    z.int().min(1),
    20,
    'Tốc độ gói client',
    'Số gói tối đa mỗi giây mỗi kết nối.',
    ['realtime'],
  ),
  'realtime.sendQueueKB': config(
    z.int().min(1).max(64),
    64,
    'Hàng đợi mỗi kết nối',
    'Giới hạn bộ nhớ hàng đợi gửi trên mỗi kết nối.',
    ['realtime'],
    { unit: 'KB' },
  ),
  'realtime.sendQueueTotalMB': config(
    z.int().min(1).max(32),
    32,
    'Hàng đợi cả tiến trình',
    'Giới hạn bộ nhớ hàng đợi gửi của tiến trình.',
    ['realtime'],
    { unit: 'MB' },
  ),
});
