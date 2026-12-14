import type {
  Account,
  ManagedAccount,
  ManagedGroup,
  ManagementScopes,
} from '../../../shared/api/p1-client';

export const hasManagedFlag = (group: ManagedGroup, flag: string) =>
  group.flags.includes(flag) || group.flags.includes('ADMINISTRATOR');
const has = hasManagedFlag;

export type AdminAccess = {
  system: boolean;
  /** Trường mình chỉnh được cài đặt cấp trường. */
  schoolSettings: ManagedGroup[];
  /** Trường mình kiểm duyệt báo cáo. */
  moderation: ManagedGroup[];
  /** Trường mình duyệt quán (`MODERATE_PLACES`) hoặc quản lý bản đồ (`MANAGE_CAMPUS_DATA`). */
  campus: ManagedGroup[];
  /** Nhóm mình kiểm duyệt (quản lý bài hoặc bình luận được báo cáo). */
  groupModeration: ManagedGroup[];
  /** Nhóm mình chỉnh được cài đặt cấp nhóm. */
  groupSettings: ManagedGroup[];
  /** Nhóm mình có quyền quản lý khác (thành viên, vai, không gian). */
  groups: ManagedGroup[];
  accounts: ManagedAccount[];
  any: boolean;
};

export function adminAccess(
  account: Account | undefined,
  scopes: ManagementScopes | undefined,
): AdminAccess {
  const system = account?.systemAdmin === true;
  const schools = scopes?.schools ?? [];
  const groups = scopes?.groups ?? [];
  const accounts = scopes?.accounts ?? [];
  const access = {
    system,
    schoolSettings: schools.filter((school) =>
      has(school, 'MANAGE_SCHOOL_SETTINGS'),
    ),
    moderation: schools.filter((school) => has(school, 'MODERATE_REPORTS')),
    campus: schools.filter(
      (school) =>
        has(school, 'MODERATE_PLACES') || has(school, 'MANAGE_CAMPUS_DATA'),
    ),
    groupModeration: groups.filter(
      (group) => has(group, 'MANAGE_POSTS') || has(group, 'MANAGE_COMMENTS'),
    ),
    groupSettings: groups.filter((group) => has(group, 'MANAGE_GROUP')),
    groups,
    accounts,
  };
  return {
    ...access,
    any:
      system || schools.length > 0 || groups.length > 0 || accounts.length > 0,
  };
}
