import { defineFeatureSection, toggle } from './registry.js';

export const opsFeatures = defineFeatureSection('ops', 'Vận hành', {
  'ops.readOnly': toggle(
    false,
    'Chế độ chỉ đọc',
    'Chặn ghi ở lớp ứng dụng khi chuyển máy.',
    ['platform'],
    ['gateway'],
    { risk: 'high', maxStaleSeconds: 60 },
  ),
  'ops.uploads': toggle(
    true,
    'Cho phép tải media lên',
    'Cho phép xin phiếu tải ảnh và video lên.',
    ['platform'],
    ['media'],
    { risk: 'high', failClosedValue: false, maxStaleSeconds: 60 },
  ),
  'ops.outboundEmail': toggle(
    true,
    'Gửi email ra ngoài',
    'Cho phép gửi email ra ngoài danh sách môi trường thử.',
    ['platform'],
    ['notification', 'identity'],
    {
      risk: 'high',
      failClosedValue: false,
      maxStaleSeconds: 60,
      forcedValues: { staging: false, drill: false },
    },
  ),
  'ops.outboundPush': toggle(
    true,
    'Gửi push ra ngoài',
    'Cho phép gửi thông báo đẩy ra ngoài.',
    ['platform'],
    ['notification'],
    {
      risk: 'high',
      failClosedValue: false,
      maxStaleSeconds: 60,
      forcedValues: { staging: false, drill: false },
    },
  ),
});
