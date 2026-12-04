import { expect, it } from 'vitest';
import { parseSeedArgs } from '../src/seed-cli.js';

const args = [
  '--school-name',
  'THPT Lý Tự Trọng',
  '--school-handle',
  'lytutrong',
  '--confession-handle',
  'lytutrongcfs',
];

it('đọc tên và hai handle, cho phép bỏ qua chủ trang', () => {
  expect(parseSeedArgs(args)).toEqual({
    name: 'THPT Lý Tự Trọng',
    schoolHandle: 'lytutrong',
    confessionHandle: 'lytutrongcfs',
    ownerUserId: null,
  });
});

it('từ chối thiếu tham số, trùng handle, UUID sai và tuỳ chọn lạ', () => {
  for (const invalid of [
    args.slice(0, -2),
    [...args.slice(0, -1), 'lytutrong'],
    [...args, '--owner-user-id', 'invalid'],
    [...args, '--unknown'],
  ]) {
    expect(() => parseSeedArgs(invalid)).toThrow('Dùng: seed-cli');
  }
});
