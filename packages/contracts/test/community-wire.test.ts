import { describe, expect, it } from 'vitest';
import {
  accountItem,
  addManager,
  communityRoutes,
  handle,
  internalRoutes,
  managerItem,
  newPageAccount,
  p1Failure,
  p1Problem,
  updateMyAccount,
} from '../src/index.js';

describe('hợp đồng tài khoản Community', () => {
  it.each(['abc', 'a_b', 'a.b', '0a0', 'a'.repeat(30)])(
    'chấp nhận handle %s',
    (value) => {
      expect(handle.safeParse(value).success).toBe(true);
    },
  );

  it.each([
    '',
    'ab',
    'a'.repeat(31),
    '.abc',
    'abc.',
    '_abc',
    'abc_',
    'a..b',
    'Abc',
    'a-b',
    'abc\n',
  ])('từ chối handle %j', (value) =>
    expect(handle.safeParse(value).success).toBe(false),
  );

  it('cập nhật phải có trường hợp lệ và từ chối trường lạ', () => {
    expect(updateMyAccount.safeParse({}).success).toBe(false);
    expect(updateMyAccount.safeParse({ handle: undefined }).success).toBe(
      false,
    );
    expect(updateMyAccount.safeParse({ bio: '', schoolId: null }).success).toBe(
      true,
    );
    expect(updateMyAccount.parse({ displayName: '  Lý Tự Trọng  ' })).toEqual({
      displayName: 'Lý Tự Trọng',
    });
    expect(
      updateMyAccount.safeParse({ bio: 'a', userId: 'bí mật' }).success,
    ).toBe(false);
  });

  it('trang có giá trị mặc định, không nhận kiểu cá nhân hay vai trò chủ trang từ tuyến thêm', () => {
    const ownerUserId = '085383c8-bc94-4aad-b289-11d0a270891e';
    const page = {
      type: 'group_page',
      handle: 'abc',
      displayName: 'Trang',
      ownerUserId,
    };
    expect(newPageAccount.parse(page)).toMatchObject({
      bio: '',
      schoolId: null,
      groupId: null,
    });
    expect(
      newPageAccount.safeParse({ ...page, type: 'personal' }).success,
    ).toBe(false);
    expect(
      newPageAccount.safeParse({ ...page, password: 'bí mật' }).success,
    ).toBe(false);
    expect(
      addManager.safeParse({ userId: ownerUserId, role: 'owner' }).success,
    ).toBe(false);
    expect(
      managerItem.safeParse({
        userId: ownerUserId,
        role: 'owner',
        addedAt: '2026-12-04T20:30:00+07:00',
      }).success,
    ).toBe(true);
    const account = {
      id: '019aeabc-0000-7000-8000-000000000001',
      type: page.type,
      handle: page.handle,
      displayName: page.displayName,
      bio: '',
      schoolId: null,
    };
    expect(accountItem.safeParse(account).success).toBe(true);
    expect(accountItem.safeParse({ ...account, id: ownerUserId }).success).toBe(
      false,
    );
    expect(
      accountItem.safeParse({ ...account, userId: ownerUserId }).success,
    ).toBe(false);
  });

  it('đăng ký quyền của từng tuyến và lỗi xung đột', () => {
    for (const definition of Object.values(communityRoutes)) {
      const mentionLookup = definition === communityRoutes.mentionLookup;
      const campusReviewerNames =
        definition === communityRoutes.campusReviewerNames;
      const moderationOnly = definition === communityRoutes.moderationCommand;
      const messagingOnly = definition === communityRoutes.messagingPeers;
      const realtimeOnly = definition === communityRoutes.realtimePresence;
      const notificationRecipient =
        definition === communityRoutes.notificationRecipient;
      expect(
        internalRoutes.allows('community', definition, 'notification'),
      ).toBe(notificationRecipient);
      expect(internalRoutes.allows('community', definition, 'gateway')).toBe(
        !moderationOnly &&
          !messagingOnly &&
          !realtimeOnly &&
          !notificationRecipient &&
          !mentionLookup &&
          !campusReviewerNames &&
          definition !== communityRoutes.profilePostTarget,
      );
      expect(internalRoutes.allows('community', definition, 'campus')).toBe(
        campusReviewerNames || definition === communityRoutes.permissionCheck,
      );
      expect(internalRoutes.allows('community', definition, 'moderation')).toBe(
        moderationOnly || definition === communityRoutes.permissionCheck,
      );
      expect(internalRoutes.allows('community', definition, 'web')).toBe(false);
      expect(internalRoutes.allows('community', definition, 'messaging')).toBe(
        messagingOnly,
      );
      expect(internalRoutes.allows('community', definition, 'realtime')).toBe(
        realtimeOnly,
      );
      const contentAllowed =
        definition === communityRoutes.permissionCheck ||
        definition === communityRoutes.managerPermission ||
        definition === communityRoutes.audienceKeys ||
        definition === communityRoutes.profilePostTarget ||
        notificationRecipient ||
        mentionLookup;
      expect(internalRoutes.allows('community', definition, 'content')).toBe(
        contentAllowed,
      );
      expect(definition.permission).toBe(
        contentAllowed ||
          moderationOnly ||
          messagingOnly ||
          realtimeOnly ||
          campusReviewerNames ||
          definition === communityRoutes.guestProfilePreview
          ? 'SERVICE'
          : definition === communityRoutes.resolveGuestShare
            ? 'PUBLIC'
            : definition.path.startsWith('/internal/v1/admin/')
              ? 'SYSTEM_ADMIN'
              : definition === communityRoutes.groupDiscovery
                ? 'MANAGE_GROUP'
                : 'OWN_SESSION',
      );
    }
    expect(p1Problem.parse(p1Failure('p1.conflict')).status).toBe(409);
  });
});
