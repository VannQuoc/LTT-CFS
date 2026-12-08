import { z } from 'zod';
import { config, defineConfigSection } from './registry.js';

export const opsConfig = defineConfigSection('ops', 'Vận hành', {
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
  'ops.settings.importMaxBytes': config(
    z.int().min(1).max(131072),
    65536,
    'Giới hạn tệp YAML cài đặt',
    'Số byte UTF-8 tối đa của tệp nhập cài đặt.',
    ['settings'],
    { unit: 'byte' },
  ),
  'ops.maintenance.banner': config(
    z.string(),
    '',
    'Nội dung banner bảo trì',
    'Để trống để không hiện banner.',
    ['gateway', 'web'],
  ),
});
