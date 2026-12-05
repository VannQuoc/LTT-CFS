import { describe, expect, it } from 'vitest';
import {
  accountCounts,
  accountPage,
  communityPaths,
  communityRoutes,
  followResult,
  friendResult,
  relationList,
  relationPageQuery,
  relationQuery,
} from '../src/community-wire.js';

const id = '019aeabc-0000-7000-8000-000000000001';
const other = '019aeabc-0000-7000-8000-000000000002';

describe('hợp đồng quan hệ Community', () => {
  it('đọc danh sách UUIDv7, giữ thứ tự và chặn trùng kể cả khác kiểu chữ', () => {
    expect(
      relationQuery.parse({ accounts: `${other},${id.toUpperCase()}` }),
    ).toEqual({ accounts: [other, id] });
    for (const accounts of [
      '',
      `${id},`,
      ` ${id}`,
      `${id},${id.toUpperCase()}`,
      'b4bf3db1-824b-4f92-b83c-e2ac21cf004d',
    ]) {
      expect(relationQuery.safeParse({ accounts }).success).toBe(false);
    }
    const ids = Array.from(
      { length: 101 },
      (_, index) => id.slice(0, -3) + index.toString(16).padStart(3, '0'),
    );
    expect(
      relationQuery.safeParse({ accounts: ids.slice(1).join(',') }).success,
    ).toBe(true);
    expect(relationQuery.safeParse({ accounts: ids.join(',') }).success).toBe(
      false,
    );
  });

  it('chỉ nhận trường khai báo và trạng thái trả về hợp lệ', () => {
    const item = {
      accountId: id,
      following: 'active',
      followsMe: false,
      friend: 'incoming',
      blocked: false,
      muted: false,
    };
    expect(relationList.parse({ items: [item] })).toEqual({ items: [item] });
    expect(
      relationList.safeParse({ items: [{ ...item, blockedBy: true }] }).success,
    ).toBe(false);
    expect(followResult.safeParse({ status: 'pending' }).success).toBe(true);
    expect(followResult.safeParse({ status: 'none' }).success).toBe(false);
    expect(friendResult.safeParse({ status: 'friends' }).success).toBe(true);
    expect(friendResult.safeParse({ status: 'incoming' }).success).toBe(false);
  });

  it('giới hạn phân trang và số đếm, không xuất trường ngoài tóm tắt tài khoản', () => {
    expect(relationPageQuery.parse({ cursor: 'YWJj', limit: '100' })).toEqual({
      cursor: 'YWJj',
      limit: 100,
    });
    for (const query of [
      { cursor: '' },
      { cursor: '*=' },
      { cursor: 'a'.repeat(129) },
      { limit: '101' },
      { limit: '1.5' },
      { limit: '0' },
    ]) {
      expect(relationPageQuery.safeParse(query).success).toBe(false);
    }
    const account = {
      id,
      type: 'personal',
      handle: 'tai_khoan',
      displayName: 'Tài khoản',
    };
    expect(
      accountPage.safeParse({ items: [account], nextCursor: null }).success,
    ).toBe(true);
    expect(
      accountPage.safeParse({
        items: [{ ...account, userId: other }],
        nextCursor: null,
      }).success,
    ).toBe(false);
    expect(accountCounts.parse({ followers: 1, following: 0 })).toEqual({
      followers: 1,
      following: 0,
    });
    expect(
      accountCounts.safeParse({ followers: -1, following: 0.1 }).success,
    ).toBe(false);
  });

  it('khớp đường dẫn công khai và quyền OWN_SESSION', () => {
    const routes = [
      'follow',
      'unfollow',
      'followers',
      'following',
      'accountCounts',
      'followRequests',
      'approveFollowRequest',
      'rejectFollowRequest',
      'removeFollower',
      'friend',
      'unfriend',
      'friendRequests',
      'friends',
      'block',
      'unblock',
      'blocks',
      'mute',
      'unmute',
      'mutes',
      'relations',
    ] as const;
    for (const key of routes) {
      expect(communityRoutes[key].path.replace('/internal/v1/', '/api/')).toBe(
        communityPaths[key],
      );
      expect(communityRoutes[key].permission).toBe('OWN_SESSION');
    }
  });
});
