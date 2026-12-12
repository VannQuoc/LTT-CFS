import { describe, expect, it } from 'vitest';
import type { Membership } from '@/shared/api/p1-client';
import { audienceChoices } from '../audience';

const school: Membership = {
  id: 's1',
  type: 'school',
  name: 'THPT Lý Tự Trọng',
  roleNames: [],
  canPost: true,
  canPostAnonymously: true,
};
const club: Membership = {
  id: 'c1',
  type: 'club',
  name: 'CLB Sách',
  roleNames: ['Thành viên'],
  canPost: true,
  canPostAnonymously: false,
};

describe('audienceChoices', () => {
  it('confession chỉ hiện nơi được đăng ẩn danh', () => {
    const ids = audienceChoices('confession', [school, club], null).map(
      (c) => c.id,
    );
    expect(ids).toEqual(['public', 'school:s1']);
  });

  it('bài viết hiện nhóm được đăng và người theo dõi', () => {
    const choices = audienceChoices('post', [school, club], null);
    expect(choices.map((c) => c.id)).toEqual([
      'public',
      'school:s1',
      'group:c1',
      'followers',
    ]);
    expect(choices[2]!.audience).toEqual({
      kind: 'group-members',
      groupId: 'c1',
    });
  });

  it('chưa có danh sách nhóm thì dùng trường trong hồ sơ', () => {
    const ids = audienceChoices('confession', null, 's9').map((c) => c.id);
    expect(ids).toEqual(['public', 'school:s9']);
    expect(audienceChoices('confession', null, null)).toHaveLength(1);
  });
});
