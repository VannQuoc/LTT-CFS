import { describe, expect, it } from 'vitest';
import { adminAccess } from '../../auth/model/admin-access';
import type { ModerationCase } from '../api/moderation-client';
import {
  escalatedFrom,
  heldByMe,
  heldByOther,
  memberActionBlocked,
  queuesFor,
  remaining,
} from '../moderation/model';

const group = (id: string, flags: string[], type = 'school') => ({
  id,
  type,
  name: id,
  flags,
});

const item = (patch: Partial<ModerationCase> = {}): ModerationCase => ({
  id: 'c1',
  targetType: 'post',
  targetId: 't1',
  version: 1,
  scope: { tier: 'school', scopeId: 's1' },
  priority: 'normal',
  reportCount: 1,
  evidenceAvailable: true,
  openedAt: '2026-12-12T00:00:00Z',
  claimedByMe: false,
  claimedUntil: null,
  overdue: false,
  guidance: null,
  ...patch,
});

describe('queuesFor', () => {
  it('dựng hàng đợi hệ thống, trường, nhóm theo đúng quyền', () => {
    const access = adminAccess(
      { systemAdmin: true },
      {
        schools: [group('s1', ['MODERATE_REPORTS']), group('s2', [])],
        groups: [
          group('g1', ['MANAGE_POSTS'], 'class'),
          group('g2', ['MANAGE_GROUP'], 'club'),
        ],
        accounts: [],
      },
    );
    expect(queuesFor(access).map(({ href }) => href)).toEqual([
      '/admin/moderation/platform',
      '/admin/moderation/school/s1',
      '/admin/moderation/group/g1',
    ]);
  });

  it('người không có quyền kiểm duyệt không có hàng đợi', () => {
    expect(queuesFor(adminAccess({}, undefined))).toEqual([]);
  });
});

describe('giữ hồ sơ', () => {
  const now = Date.parse('2026-12-12T10:00:00Z');
  it('phân biệt mình giữ, người khác giữ, đã hết hạn', () => {
    const until = '2026-12-12T10:05:00Z';
    expect(
      heldByMe(item({ claimedByMe: true, claimedUntil: until }), now),
    ).toBe(true);
    expect(heldByOther(item({ claimedUntil: until }), now)).toBe(true);
    const expired = item({ claimedUntil: '2026-12-12T09:59:00Z' });
    expect(heldByOther(expired, now)).toBe(false);
    expect(heldByMe({ ...expired, claimedByMe: true }, now)).toBe(false);
  });

  it('đếm ngược dạng phút:giây, không âm', () => {
    expect(remaining('2026-12-12T10:01:05Z', now)).toBe('1:05');
    expect(remaining('2026-12-12T09:00:00Z', now)).toBe('0:00');
  });
});

describe('quy tắc hiển thị', () => {
  it('hồ sơ chuyển lên từ cấp dưới có nhãn cấp gốc', () => {
    const groupCase = item({ scope: { tier: 'group', scopeId: 'g1' } });
    expect(escalatedFrom(groupCase, { tier: 'school', scopeId: 's1' })).toBe(
      'Nhóm',
    );
    expect(escalatedFrom(groupCase, { tier: 'group', scopeId: 'g1' })).toBe(
      undefined,
    );
  });

  it('nội dung ẩn danh không cho hạn chế hay cấm người đăng', () => {
    expect(memberActionBlocked(true)).toBe(true);
    expect(memberActionBlocked(false)).toBe(false);
    expect(memberActionBlocked(undefined)).toBe(false);
  });
});
