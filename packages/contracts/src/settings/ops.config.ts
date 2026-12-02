import { z } from 'zod';
import { config, defineConfigSection } from './registry.js';

export const opsConfig = defineConfigSection('ops', 'Vận hành', {
  'ops.overload.eventLoopDelayMs': config(
    z.int().min(1),
    200,
    'Ngưỡng quá tải event loop',
    'Độ trễ event loop kích hoạt tự bảo vệ.',
    ['gateway'],
    { unit: 'ms' },
  ),
  'ops.maintenance.banner': config(
    z.string(),
    '',
    'Nội dung banner bảo trì',
    'Để trống để không hiện banner.',
    ['gateway', 'web'],
  ),
});
