import { z } from 'zod';
import { config, defineConfigSection } from './registry.js';

export const opsConfig = defineConfigSection('ops', 'Vận hành', {
  'ops.serviceHttp.timeoutMs': config(
    z.int().min(100).max(60000),
    5000,
    'Hạn HTTP giữa các service',
    'Thời gian tối đa cho HTTP nội bộ của Content, Campus, Moderation, Notification và Settings.',
    ['content', 'campus', 'moderation', 'notification', 'settings'],
    { unit: 'ms' },
  ),
  'ops.settings.reconcileBatchSize': config(
    z.int().min(1).max(1000),
    50,
    'Cỡ lô đối soát cấu hình',
    'Số dòng đọc mỗi lượt khi đồng bộ cơ sở dữ liệu với KV.',
    ['settings'],
  ),
  'ops.settings.reconcileMs': config(
    z.int().min(1000).max(3600000),
    30000,
    'Chu kỳ đối soát cấu hình',
    'Khoảng chờ giữa các lần đồng bộ lại cấu hình và tuỳ chọn sang KV.',
    ['settings'],
    { unit: 'ms' },
  ),
  'ops.gateway.upstreamTimeoutMs': config(
    z.int().min(100).max(30000),
    5000,
    'Hạn gọi HTTP từ Gateway',
    'Số mili giây tối đa chờ service nội bộ trả lời.',
    ['gateway'],
    { unit: 'ms' },
  ),
  'ops.overload.eventLoopDelayMs': config(
    z.int().min(1),
    200,
    'Ngưỡng quá tải event loop',
    'Độ trễ event loop kích hoạt tự bảo vệ.',
    ['gateway'],
    { unit: 'ms' },
  ),
  'ops.settings.importMaxDepth': config(
    z.int().min(4).max(32),
    32,
    'Độ sâu tệp YAML',
    'Giới hạn số lớp lồng nhau khi kiểm tra tệp nhập.',
    ['settings'],
  ),
  'ops.settings.importMaxBytes': config(
    z.int().min(1).max(131072),
    65536,
    'Giới hạn tệp YAML cài đặt',
    'Số byte UTF-8 tối đa của tệp nhập cài đặt.',
    ['settings'],
    { unit: 'byte' },
  ),
  'ops.settings.historyPageSize': config(
    z.int().min(1).max(100),
    25,
    'Cỡ trang lịch sử cấu hình',
    'Số bản ghi lịch sử mặc định trong web quản trị và CLI loopback.',
    ['settings'],
  ),
  'ops.maintenance.banner': config(
    z.string(),
    '',
    'Nội dung banner bảo trì',
    'Để trống để không hiện banner.',
    ['gateway', 'web'],
  ),
});
