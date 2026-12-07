import { z } from 'zod';
import { config, defineConfigSection } from './registry.js';

export const emailConfig = defineConfigSection('email', 'Email', {
  'email.transport': config(
    z.enum(['log', 'resend']),
    'log',
    'Kênh gửi email',
    'Chọn ghi nhận loại thư hoặc gửi email giao dịch qua Resend.',
    ['identity'],
    { risk: 'high' },
  ),
  'email.sendTimeoutMs': config(
    z.int().min(100).max(10000),
    2000,
    'Hạn chờ gửi email',
    'Thời gian chờ phản hồi của nhà cung cấp cho mỗi lần gửi.',
    ['identity'],
    { unit: 'ms' },
  ),
  'email.sendRetries': config(
    z.int().min(0).max(3),
    1,
    'Số lần thử gửi email lại',
    'Số lần thử lại sau lỗi tạm thời của nhà cung cấp.',
    ['identity'],
  ),
  'email.sendRetryDelayMs': config(
    z.int().min(100).max(5000),
    500,
    'Khoảng chờ gửi email lại',
    'Thời gian chờ giữa hai lần gửi khi nhà cung cấp gặp lỗi tạm thời.',
    ['identity'],
    { unit: 'ms' },
  ),
  'email.stagingAllowlist': config(
    z.array(z.email()),
    [],
    'Danh sách nhận email thử',
    'Giới hạn người nhận email trên staging.',
    ['notification', 'identity'],
    { risk: 'high' },
  ),
});
