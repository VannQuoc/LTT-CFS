import type { GroupType } from './group-type.js';

export const defaultSpaces = [
  { kind: 'public', name: 'Công khai', position: 0 },
  { kind: 'members', name: 'Thành viên', position: 1 },
  { kind: 'announcements', name: 'Thông báo', position: 2 },
] as const;

export const announcementPermissions = ['POST', 'CREATE_POLL'] as const;

type RolePermission =
  | 'VIEW_SPACE'
  | 'POST'
  | 'COMMENT'
  | 'REACT'
  | 'ATTACH_MEDIA'
  | 'CREATE_POLL'
  | 'PIN_POSTS'
  | 'MANAGE_POSTS'
  | 'MANAGE_COMMENTS'
  | 'KICK_MEMBERS'
  | 'TIMEOUT_MEMBERS'
  | 'APPROVE_JOIN_REQUESTS'
  | 'INVITE_MEMBERS'
  | 'MODERATE_REPORTS'
  | 'BAN_MEMBERS'
  | 'SANCTION_USERS'
  | 'VIEW_ANONYMOUS_AUTHOR'
  | 'VIEW_AUDIT_LOG'
  | 'MENTION_EVERYONE'
  | 'MANAGE_TAGS'
  | 'MANAGE_ROLES'
  | 'MANAGE_SPACES'
  | 'MANAGE_GROUP'
  | 'MANAGE_CAMPUS_DATA'
  | 'GRANT_BADGES'
  | 'POST_OFFICIAL_NEWS'
  | 'MANAGE_CHILD_GROUPS'
  | 'MANAGE_SCHOOL_SETTINGS';

export function createDefaultRoles(
  permissionBit: Record<RolePermission, bigint>,
) {
  function bits(...names: RolePermission[]) {
    return names.reduce((mask, name) => mask | permissionBit[name], 0n);
  }

  const everyone = {
    name: '@everyone',
    position: 0,
    permissions: bits(
      'VIEW_SPACE',
      'POST',
      'COMMENT',
      'REACT',
      'ATTACH_MEDIA',
      'CREATE_POLL',
    ),
    announcements: false,
  };

  const moderator = bits(
    'PIN_POSTS',
    'MANAGE_POSTS',
    'MANAGE_COMMENTS',
    'KICK_MEMBERS',
    'TIMEOUT_MEMBERS',
    'APPROVE_JOIN_REQUESTS',
    'INVITE_MEMBERS',
    'MODERATE_REPORTS',
  );
  const senior =
    moderator |
    bits(
      'BAN_MEMBERS',
      'SANCTION_USERS',
      'VIEW_ANONYMOUS_AUTHOR',
      'VIEW_AUDIT_LOG',
    );
  const classCommittee = bits(
    'PIN_POSTS',
    'MENTION_EVERYONE',
    'INVITE_MEMBERS',
    'APPROVE_JOIN_REQUESTS',
  );
  const classLeader =
    classCommittee |
    bits(
      'MANAGE_POSTS',
      'MANAGE_COMMENTS',
      'KICK_MEMBERS',
      'TIMEOUT_MEMBERS',
      'MANAGE_TAGS',
    );
  const clubLeader =
    classLeader | bits('MANAGE_ROLES', 'MANAGE_SPACES', 'MANAGE_GROUP');

  return {
    school: [
      everyone,
      {
        name: 'Biên tập tiện ích',
        position: 1,
        permissions: bits('MANAGE_CAMPUS_DATA'),
        announcements: false,
      },
      {
        name: 'Mod',
        position: 2,
        permissions: moderator,
        announcements: false,
      },
      {
        name: 'Mod cao cấp',
        position: 3,
        permissions: senior,
        announcements: false,
      },
      {
        name: 'Quản trị trường',
        position: 4,
        announcements: true,
        permissions:
          senior |
          bits(
            'MENTION_EVERYONE',
            'MANAGE_ROLES',
            'MANAGE_TAGS',
            'MANAGE_SPACES',
            'MANAGE_GROUP',
            'GRANT_BADGES',
            'POST_OFFICIAL_NEWS',
            'MANAGE_CAMPUS_DATA',
            'MANAGE_CHILD_GROUPS',
            'MANAGE_SCHOOL_SETTINGS',
          ),
      },
    ],
    class: [
      everyone,
      {
        name: 'Ban cán sự',
        position: 1,
        permissions: classCommittee,
        announcements: true,
      },
      {
        name: 'Lớp trưởng',
        position: 2,
        permissions: classLeader,
        announcements: true,
      },
    ],
    club: [
      everyone,
      {
        name: 'Ban chủ nhiệm',
        position: 1,
        permissions: classCommittee,
        announcements: true,
      },
      {
        name: 'Chủ nhiệm',
        position: 2,
        permissions: clubLeader,
        announcements: true,
      },
    ],
    grade: [
      everyone,
      {
        name: 'Ban điều hành khối',
        position: 1,
        announcements: true,
        permissions: bits(
          'PIN_POSTS',
          'MANAGE_POSTS',
          'MANAGE_COMMENTS',
          'MENTION_EVERYONE',
          'INVITE_MEMBERS',
          'APPROVE_JOIN_REQUESTS',
        ),
      },
    ],
    custom: [
      everyone,
      {
        name: 'Quản trị nhóm',
        position: 1,
        permissions: clubLeader,
        announcements: true,
      },
    ],
  } as const satisfies Record<GroupType, readonly (typeof everyone)[]>;
}
