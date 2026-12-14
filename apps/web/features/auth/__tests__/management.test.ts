import { describe, expect, it } from 'vitest';
import { adminAccess } from '../model/admin-access';

const school = (flags: string[]) => ({
  id: 's1',
  type: 'school',
  name: 'THPT Lý Tự Trọng',
  flags,
});

describe('adminAccess', () => {
  it('người không quản lý gì không vào được khu quản lý', () => {
    expect(adminAccess({ systemAdmin: false }, undefined).any).toBe(false);
    expect(adminAccess({}, { schools: [], groups: [], accounts: [] }).any).toBe(
      false,
    );
  });

  it('mod trường vào được nhưng không có cài đặt trường', () => {
    const access = adminAccess(
      {},
      { schools: [school(['MODERATE_REPORTS'])], groups: [], accounts: [] },
    );
    expect(access.any).toBe(true);
    expect(access.system).toBe(false);
    expect(access.moderation).toHaveLength(1);
    expect(access.schoolSettings).toHaveLength(0);
  });

  it('người duyệt quán hoặc quản lý dữ liệu Campus có mục quán và bản đồ', () => {
    const access = adminAccess(
      {},
      {
        schools: [
          school(['MODERATE_PLACES']),
          { ...school(['MANAGE_CAMPUS_DATA']), id: 's2' },
          { ...school(['MODERATE_REPORTS']), id: 's3' },
        ],
        groups: [],
        accounts: [],
      },
    );
    expect(access.campus.map(({ id }) => id)).toEqual(['s1', 's2']);
    expect(access.schoolSettings).toHaveLength(0);
  });

  it('ADMINISTRATOR bao gồm cài đặt trường và nhóm', () => {
    const access = adminAccess(
      {},
      {
        schools: [school(['ADMINISTRATOR'])],
        groups: [{ ...school(['ADMINISTRATOR']), id: 'g1', type: 'class' }],
        accounts: [],
      },
    );
    expect(access.schoolSettings).toHaveLength(1);
    expect(access.campus).toHaveLength(1);
    expect(access.groupSettings).toHaveLength(1);
  });

  it('người quản lý trang chỉ có danh sách trang để đăng thay', () => {
    const access = adminAccess(
      {},
      {
        schools: [],
        groups: [],
        accounts: [
          { id: 'a1', type: 'group_page', name: 'Lớp 11A3', role: 'editor' },
        ],
      },
    );
    expect(access.any).toBe(true);
    expect(access.accounts.map(({ name }) => name)).toEqual(['Lớp 11A3']);
  });

  it('nhóm có quyền quản lý bài hoặc bình luận có hàng đợi kiểm duyệt', () => {
    const access = adminAccess(
      {},
      {
        schools: [],
        groups: [
          { ...school(['MANAGE_COMMENTS']), id: 'g1', type: 'class' },
          { ...school(['MANAGE_GROUP']), id: 'g2', type: 'club' },
        ],
        accounts: [],
      },
    );
    expect(access.groupModeration.map(({ id }) => id)).toEqual(['g1']);
  });
});
