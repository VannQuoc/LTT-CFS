import { expect, it, vi } from 'vitest';
import { Relations } from '../src/modules/relations/application/relations.js';
import type {
  RelationTransaction,
  Target,
} from '../src/modules/relations/application/store.js';
import { TestRelationSettings } from './relation-settings.js';

const actor = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const mine = {
  id: '019aeabc-0000-7000-8000-000000000001',
  type: 'personal',
  handle: 'tai_khoan',
  displayName: 'Tài khoản',
  userId: actor,
  canHaveFollowers: true,
} as const satisfies Target;
const target = {
  ...mine,
  id: '019aeabc-0000-7000-8000-000000000002',
  userId: other,
};

function setup(privateUsers = new Set<string>()) {
  const tx = {
    target: vi.fn<RelationTransaction['target']>(async (id) =>
      id === mine.id ? mine : id === target.id ? target : undefined,
    ),
    blockedBetween: vi.fn<RelationTransaction['blockedBetween']>(
      async () => false,
    ),
    followStatus: vi.fn<RelationTransaction['followStatus']>(
      async () => 'none',
    ),
    counts: vi.fn<RelationTransaction['counts']>(),
    page: vi.fn<RelationTransaction['page']>(async () => []),
    items: vi.fn<RelationTransaction['items']>(),
    lockUsers: vi.fn<RelationTransaction['lockUsers']>(),
    followTotal: vi.fn<RelationTransaction['followTotal']>(async () => 0),
    addFollow: vi.fn<RelationTransaction['addFollow']>(),
    approveFollow: vi.fn<RelationTransaction['approveFollow']>(),
    deleteFollow: vi.fn<RelationTransaction['deleteFollow']>(),
    friendStatus: vi.fn<RelationTransaction['friendStatus']>(
      async () => 'none',
    ),
    friendTotal: vi.fn<RelationTransaction['friendTotal']>(async () => 0),
    addFriendRequest: vi.fn<RelationTransaction['addFriendRequest']>(),
    addFriendship: vi.fn<RelationTransaction['addFriendship']>(),
    deleteFriendRelations:
      vi.fn<RelationTransaction['deleteFriendRelations']>(),
    hasBlock: vi.fn<RelationTransaction['hasBlock']>(async () => false),
    blockTotal: vi.fn<RelationTransaction['blockTotal']>(async () => 0),
    addBlock: vi.fn<RelationTransaction['addBlock']>(),
    deleteBlock: vi.fn<RelationTransaction['deleteBlock']>(),
    hasMute: vi.fn<RelationTransaction['hasMute']>(async () => false),
    muteTotal: vi.fn<RelationTransaction['muteTotal']>(async () => 0),
    addMute: vi.fn<RelationTransaction['addMute']>(),
    deleteMute: vi.fn<RelationTransaction['deleteMute']>(),
  } satisfies RelationTransaction;
  const read = vi.fn();
  const settings = new TestRelationSettings(privateUsers);
  const getOrCreateMine = vi.fn(async () => ({
    ...mine,
    bio: '',
    schoolId: null,
    handleChangedAt: null,
  }));
  return {
    relations: new Relations(
      {
        read: (run) => {
          read();
          return run(tx);
        },
        transaction: (run) => run(tx),
      },
      settings,
      getOrCreateMine,
    ),
    settings,
    tx,
    read,
    getOrCreateMine,
  };
}

it.each([
  [false, undefined, 'active'],
  [true, undefined, 'pending'],
  [false, 'throw', 'pending'],
  [false, 'undefined', 'pending'],
] as const)(
  'tra cài đặt của chủ tài khoản và mặc định chờ khi không đọc được (%s, %s)',
  async (privateAccount, unreadable, status) => {
    const { relations, settings, tx } = setup(
      new Set(privateAccount ? [other] : [actor]),
    );
    settings.unreadable = unreadable;
    expect(await relations.follow(actor, target.id)).toEqual({ status });
    expect(tx.addFollow).toHaveBeenCalledExactlyOnceWith(
      actor,
      target.id,
      status,
    );
    expect(tx.lockUsers).toHaveBeenCalledExactlyOnceWith(actor, other);
  },
);

it('đổi yêu cầu đến thành tình bạn trong cùng giao dịch', async () => {
  const { relations, tx } = setup();
  tx.friendStatus.mockResolvedValueOnce('incoming');
  expect(await relations.friend(actor, target.id)).toEqual({
    status: 'friends',
  });
  expect(tx.deleteFriendRelations).toHaveBeenCalledExactlyOnceWith(
    actor,
    other,
  );
  expect(tx.addFriendship).toHaveBeenCalledExactlyOnceWith(actor, other);
  expect(tx.addFriendRequest).not.toHaveBeenCalled();
});

it('từ chối theo dõi khi loại tài khoản không có năng lực nhận người theo dõi', async () => {
  const { relations, tx } = setup();
  tx.target.mockImplementation(async (id) =>
    id === mine.id ? mine : { ...target, canHaveFollowers: false },
  );
  await expect(relations.follow(actor, target.id)).rejects.toMatchObject({
    code: 'p1.invalid_request',
  });
  expect(tx.addFollow).not.toHaveBeenCalled();
});

it('ẩn chặn khỏi thao tác theo dõi và kết bạn bằng cùng lỗi với tài khoản không tồn tại', async () => {
  const { relations, tx } = setup();
  tx.blockedBetween.mockResolvedValue(true);
  const hidden = { code: 'p1.not_found' };
  await expect(relations.follow(actor, target.id)).rejects.toMatchObject(
    hidden,
  );
  await expect(relations.friend(actor, target.id)).rejects.toMatchObject(
    hidden,
  );
  await expect(
    relations.follow(actor, '019aeabc-0000-7000-8000-000000000003'),
  ).rejects.toMatchObject(hidden);
  expect(tx.addFollow).not.toHaveBeenCalled();
  expect(tx.addFriendRequest).not.toHaveBeenCalled();
});

it.each([
  ['follow', 'community.follow.maxFollowing', 'followTotal', 'addFollow'],
  ['friend', 'community.friend.max', 'friendTotal', 'addFriendRequest'],
  ['block', 'community.block.max', 'blockTotal', 'addBlock'],
  ['mute', 'community.mute.max', 'muteTotal', 'addMute'],
] as const)(
  'áp dụng trần cấu hình cho %s',
  async (operation, key, total, add) => {
    const { relations, settings, tx } = setup();
    settings.numbers[key] = 1;
    tx[total].mockResolvedValue(1);
    await expect(relations[operation](actor, target.id)).rejects.toMatchObject({
      code: 'p1.conflict',
    });
    expect(tx[add]).not.toHaveBeenCalled();
  },
);

it('lặp lại thao tác đã áp dụng không tiêu tốn hạn mức', async () => {
  const { relations, tx } = setup();
  tx.followStatus.mockResolvedValue('pending');
  tx.friendStatus.mockResolvedValue('outgoing');
  tx.hasBlock.mockResolvedValue(true);
  tx.hasMute.mockResolvedValue(true);
  expect(await relations.follow(actor, target.id)).toEqual({
    status: 'pending',
  });
  expect(await relations.friend(actor, target.id)).toEqual({
    status: 'outgoing',
  });
  await relations.block(actor, target.id);
  await relations.mute(actor, target.id);
  for (const total of [
    tx.followTotal,
    tx.friendTotal,
    tx.blockTotal,
    tx.muteTotal,
  ]) {
    expect(total).not.toHaveBeenCalled();
  }
});

it('áp dụng trần đọc lô và từ chối con trỏ lỗi trước khi đọc kho', async () => {
  const { relations, settings, read, getOrCreateMine } = setup();
  settings.numbers['community.relation.maxBatch'] = 1;
  await expect(
    relations.batch(actor, [mine.id, target.id]),
  ).rejects.toMatchObject({ code: 'p1.invalid_request' });
  await expect(
    relations.list(actor, 'friends', { cursor: 'a' }),
  ).rejects.toMatchObject({ code: 'p1.invalid_request' });
  expect(read).not.toHaveBeenCalled();
  expect(getOrCreateMine).not.toHaveBeenCalled();
});

it('lấy kích thước trang mặc định từ cấu hình', async () => {
  const { relations, settings, tx } = setup();
  settings.numbers['community.relation.pageSize'] = 17;
  await relations.accountList(actor, mine.id, 'followers', {});
  expect(tx.page).toHaveBeenCalledExactlyOnceWith(
    'followers',
    mine,
    actor,
    undefined,
    18,
  );
});

it.each([
  'follow',
  'unfollow',
  'friend',
  'unfriend',
  'block',
  'unblock',
  'mute',
  'unmute',
] as const)(
  'từ chối tự nhắm tài khoản cá nhân khi gọi %s',
  async (operation) => {
    const { relations, tx } = setup();
    await expect(relations[operation](actor, mine.id)).rejects.toMatchObject({
      code: 'p1.invalid_request',
    });
    expect(tx.lockUsers).not.toHaveBeenCalled();
  },
);

it('kiểm tra giới hạn của người gửi đơn khi chấp nhận kết bạn', async () => {
  const { relations, settings, tx } = setup();
  settings.numbers['community.friend.max'] = 1;
  tx.friendStatus.mockResolvedValueOnce('incoming');
  tx.friendTotal.mockImplementation(async (user) => (user === other ? 1 : 0));
  await expect(relations.friend(actor, target.id)).rejects.toMatchObject({
    code: 'p1.conflict',
  });
  expect(tx.deleteFriendRelations).not.toHaveBeenCalled();
  expect(tx.addFriendship).not.toHaveBeenCalled();
});
