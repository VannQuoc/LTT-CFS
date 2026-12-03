import { z } from 'zod';
import { config, defineConfigSection } from './registry.js';

const rate = (value: number, label: string, description: string) =>
  config(z.int().min(1).max(100_000), value, label, description, ['gateway'], {
    unit: 'request/s',
    risk: 'high',
  });

export const ratelimitConfig = defineConfigSection(
  'ratelimit',
  'Giới hạn tần suất',
  {
    'ratelimit.gateway.ipPerSecond': rate(
      30,
      'Tốc độ theo IP',
      'Giới hạn dùng chung qua Valkey cho mỗi IP.',
    ),
    'ratelimit.gateway.userPerSecond': rate(
      15,
      'Tốc độ theo tài khoản',
      'Giới hạn dùng chung qua Valkey cho mỗi người dùng.',
    ),
    'ratelimit.gateway.localIpPerSecond': rate(
      60,
      'Trần cục bộ theo IP',
      'Giới hạn cho mỗi IP trong một tiến trình Gateway.',
    ),
    'ratelimit.gateway.localUserPerSecond': rate(
      30,
      'Trần cục bộ theo tài khoản',
      'Giới hạn cho mỗi người dùng trong một tiến trình Gateway.',
    ),
    'ratelimit.gateway.localTotalPerSecond': rate(
      1000,
      'Trần tổng cục bộ',
      'Giới hạn tổng số yêu cầu vào một tiến trình Gateway.',
    ),
    'ratelimit.gateway.localMaxKeys': config(
      z.int().min(1).max(100_000),
      10_000,
      'Số khóa giới hạn cục bộ',
      'Số IP và người dùng tối đa được lưu trong một tiến trình Gateway.',
      ['gateway'],
      { apply: 'restart' },
    ),
    'ratelimit.gateway.valkeyTimeoutMs': config(
      z.int().min(1).max(1000),
      50,
      'Hạn chờ Valkey',
      'Thời gian chờ kiểm tra giới hạn phân tán trước khi dùng trần cục bộ.',
      ['gateway'],
      { unit: 'ms', apply: 'restart' },
    ),
  },
);
