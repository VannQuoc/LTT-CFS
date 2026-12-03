import { describe, expect, it } from 'vitest';
import { canOpenAdmin, homeDestination } from '../model/route-access';
import { tokenSessionId } from '../model/session';

describe('Điều hướng theo phiên', () => {
  it('chuyển vào bảng tin khi phiên đã xác nhận', () => {
    expect(homeDestination('signed-in')).toBe('/feed');
  });

  it.each(['checking', 'signed-out', 'offline'] as const)(
    'giữ trang khách khi trạng thái là %s',
    (status) => {
      expect(homeDestination(status)).toBeNull();
    },
  );

  it('chỉ mở giao diện quản trị khi Identity trả cờ true', () => {
    expect(canOpenAdmin({ systemAdmin: true })).toBe(true);
    expect(canOpenAdmin({ systemAdmin: false })).toBe(false);
    expect(canOpenAdmin({ displayName: 'Thành viên' })).toBe(false);
    expect(canOpenAdmin(undefined)).toBe(false);
  });

  it('lấy sid của phiên hiện hành cho lệnh đăng xuất và chịu được JWT lỗi', () => {
    const payload = btoa(JSON.stringify({ sub: 'user', sid: 'session' }));
    expect(tokenSessionId('header.' + payload + '.signature')).toBe('session');
    expect(tokenSessionId('broken')).toBe('');
  });
});
