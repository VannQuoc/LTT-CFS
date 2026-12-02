import { toggle } from '@ltt/contracts';
import { deferred } from '@ltt/testing';
import { expect, test, vi } from 'vitest';
import { resolveSetting, SettingsClient } from '../src/index.js';
import type {
  SettingsEvent,
  SettingsTransport,
  SettingsUpdate,
} from '../src/index.js';

function fakeTransport() {
  const initial = deferred<readonly SettingsUpdate[]>();
  let receive: ((event: SettingsEvent) => void) | undefined;
  let signal: AbortSignal | undefined;
  const transport: SettingsTransport = {
    connect: vi.fn((_reader, onEvent, abort) => {
      receive = onEvent;
      signal = abort;
      return initial.promise;
    }),
  };
  return {
    initial,
    transport,
    emit(event: SettingsEvent) {
      if (!receive) throw new Error('Transport chưa kết nối.');
      receive(event);
    },
    get signal() {
      return signal;
    },
  };
}

const privateAccount = {
  scope: 'user',
  scopeId: 'alice',
  key: 'privacy.privateAccount',
} as const;
const maxImage = { scope: 'platform', key: 'media.upload.maxImageMB' } as const;
const context = { user: 'alice' };

test('chờ snapshot, nhận cập nhật trong lúc tải, bỏ qua bản cũ và bản lặp', async () => {
  const fake = fakeTransport();
  const client = new SettingsClient(fake.transport, {
    reader: 'media',
    appEnv: 'production',
  });
  const start = client.start();
  expect(client.start()).toBe(start);
  expect(client.ready).toBe(false);
  expect(client.get('privacy.privateAccount', context)).toBe(true);
  await Promise.resolve();
  expect(fake.transport.connect).toHaveBeenCalledOnce();
  expect(fake.transport.connect).toHaveBeenCalledWith(
    'media',
    expect.any(Function),
    expect.any(AbortSignal),
  );
  fake.emit({ type: 'update', update: { ...maxImage, version: 2, value: 12 } });
  fake.initial.resolve([{ ...maxImage, version: 1, value: 11 }]);
  await start;
  expect(client.ready).toBe(true);
  expect(client.get('media.upload.maxImageMB')).toBe(12);
  fake.emit({ type: 'update', update: { ...maxImage, version: 1, value: 10 } });
  fake.emit({ type: 'update', update: { ...maxImage, version: 2, value: 13 } });
  expect(client.get('media.upload.maxImageMB')).toBe(12);
  fake.emit({ type: 'update', update: { ...maxImage, version: 3, value: 13 } });
  expect(client.get('media.upload.maxImageMB')).toBe(13);
});

test('giữ bản trước khi dữ liệu sai, bỏ qua khoá lạ và giữ tombstone theo phiên bản', async () => {
  const fake = fakeTransport();
  const warn = vi.fn();
  const client = new SettingsClient(fake.transport, {
    reader: 'media',
    appEnv: 'dev',
    warn,
  });
  fake.initial.resolve([{ ...maxImage, version: 1, value: 12 }]);
  await client.start();
  fake.emit({
    type: 'update',
    update: { ...maxImage, key: 'future.notKnown', version: 2, value: true },
  });
  fake.emit({
    type: 'update',
    update: {
      ...maxImage,
      scope: 'school',
      scopeId: 's1',
      version: 2,
      value: 13,
    },
  });
  fake.emit({
    type: 'update',
    update: { ...maxImage, version: 3, value: 'raw-sensitive-value' },
  });
  expect(warn.mock.calls).toEqual([
    ['settings.invalid', maxImage.key],
    ['settings.invalid', maxImage.key],
  ]);
  expect(client.get('media.upload.maxImageMB')).toBe(12);
  fake.emit({
    type: 'update',
    update: { ...maxImage, version: 2, deleted: true },
  });
  fake.emit({ type: 'update', update: { ...maxImage, version: 1, value: 13 } });
  expect(client.get('media.upload.maxImageMB')).toBe(10);
});

test('mất watch đủ lâu thì dùng giá trị an toàn, hồi phục khi nhận snapshot', async () => {
  const fake = fakeTransport();
  const warn = vi.fn();
  let time = 0;
  const client = new SettingsClient(fake.transport, {
    reader: 'media',
    appEnv: 'dev',
    warn,
    now: () => time,
  });
  fake.initial.resolve([
    { ...privateAccount, version: 1, value: false },
    { ...maxImage, version: 1, value: 12 },
  ]);
  await client.start();
  expect(client.get('privacy.privateAccount', { user: 'bob' })).toBe(false);
  fake.emit({ type: 'offline' });
  time = 59_999;
  fake.emit({ type: 'offline' });
  expect(client.get('privacy.privateAccount', context)).toBe(false);
  time = 60_000;
  expect(client.get('privacy.privateAccount', context)).toBe(true);
  expect(client.get('privacy.privateAccount', context)).toBe(true);
  expect(client.get('media.upload.maxImageMB')).toBe(12);
  expect(warn.mock.calls).toEqual([
    ['settings.unavailable'],
    ['settings.stale', 'privacy.privateAccount'],
  ]);
  fake.emit({
    type: 'snapshot',
    updates: [{ ...privateAccount, version: 2, value: false }],
  });
  expect(client.get('privacy.privateAccount', context)).toBe(false);
});

test('ops.readOnly duy trì giá trị đã tải khi watch đứt lâu', async () => {
  const fake = fakeTransport();
  let time = 0;
  const client = new SettingsClient(fake.transport, {
    reader: 'gateway',
    appEnv: 'dev',
    now: () => time,
  });
  fake.initial.resolve([
    { scope: 'platform', key: 'ops.readOnly', version: 1, value: true },
  ]);
  await client.start();
  fake.emit({ type: 'offline' });
  time = 90_000;
  expect(client.get('ops.readOnly')).toBe(true);
});

test.each(['staging', 'drill'] as const)(
  '%s luôn ép tắt email và push ra ngoài',
  async (appEnv) => {
    const fake = fakeTransport();
    const client = new SettingsClient(fake.transport, {
      reader: 'notification',
      appEnv,
    });
    fake.initial.resolve([
      {
        scope: 'platform',
        key: 'ops.outboundEmail',
        version: 1,
        value: true,
        locked: true,
      },
      {
        scope: 'platform',
        key: 'ops.outboundPush',
        version: 1,
        value: true,
        locked: true,
      },
    ]);
    await client.start();
    expect(client.get('ops.outboundEmail')).toBe(false);
    expect(client.get('ops.outboundPush')).toBe(false);
  },
);

test('khởi động thất bại báo lỗi cố định, không sẵn sàng và cho thử lại', async () => {
  const warn = vi.fn();
  let calls = 0;
  const client = new SettingsClient(
    {
      connect() {
        calls += 1;
        if (calls === 1) throw new Error('raw-sensitive-value');
        return Promise.resolve([]);
      },
    },
    { reader: 'realtime', appEnv: 'dev', warn },
  );
  await expect(client.start()).rejects.toThrow(
    /^Không tải được cấu hình ban đầu\.$/,
  );
  expect(warn.mock.calls).toEqual([['settings.unavailable']]);
  expect(client.get('privacy.showOnline', context)).toBe(false);
  expect(client.ready).toBe(false);
  await client.start();
  expect(client.ready).toBe(true);
  expect(client.get('privacy.showOnline', context)).toBe(true);
});

test('stop huỷ kết nối, dọn bộ nhớ và bỏ qua event từ lần tải đã huỷ', async () => {
  const fake = fakeTransport();
  const client = new SettingsClient(fake.transport, {
    reader: 'media',
    appEnv: 'dev',
  });
  const start = client.start();
  await Promise.resolve();
  client.stop();
  expect(fake.signal?.aborted).toBe(true);
  fake.emit({ type: 'update', update: { ...maxImage, version: 2, value: 12 } });
  fake.initial.resolve([]);
  await expect(start).rejects.toThrow('Không tải được cấu hình ban đầu');
  expect(client.ready).toBe(false);
  expect(client.get('media.upload.maxImageMB')).toBe(10);
});

test('cách ly trường, nhóm và ưu tiên khoá ở cấp trên', async () => {
  const fake = fakeTransport();
  const client = new SettingsClient(fake.transport, {
    reader: 'community',
    appEnv: 'dev',
  });
  const key = 'group.join.requireApproval';
  fake.initial.resolve([
    {
      scope: 'school',
      scopeId: 's1',
      key,
      version: 1,
      value: true,
      locked: true,
    },
    { scope: 'group', scopeId: 'g1', key, version: 1, value: false },
  ]);
  await client.start();
  expect(client.get(key, { school: 's1', group: 'g1' })).toBe(true);
  expect(client.get(key, { school: 's2', group: 'g1' })).toBe(false);
  expect(
    client.get(key, { school: 's2', group: 'g2', groupKind: 'independent' }),
  ).toBe(false);
  expect(
    client.get(key, { school: 's2', group: 'g2', groupKind: 'class' }),
  ).toBe(true);
});

test('không cho sửa giá trị mảng đang cache qua đối tượng trả về', async () => {
  const fake = fakeTransport();
  const client = new SettingsClient(fake.transport, {
    reader: 'content',
    appEnv: 'dev',
  });
  fake.initial.resolve([
    {
      scope: 'platform',
      key: 'content.confession.randomDelayMinutes',
      version: 1,
      value: [2, 8],
    },
  ]);
  await client.start();
  client.get('content.confession.randomDelayMinutes')[0] = 4;
  expect(client.get('content.confession.randomDelayMinutes')).toEqual([2, 8]);
});

test('giải mọi tổ hợp override và khoá ở bốn cấp theo thứ tự ưu tiên', () => {
  const definition = toggle(
    false,
    'Nhãn',
    'Mô tả',
    ['platform', 'school', 'group', 'user'],
    ['test'],
  );
  for (let present = 0; present < 16; present += 1) {
    for (let locked = 0; locked < 8; locked += 1) {
      const overrides = Array.from({ length: 4 }, (_, i) =>
        present & (1 << i)
          ? {
              version: 1,
              locked: Boolean(locked & (1 << i)),
              deleted: false,
              value: i,
            }
          : undefined,
      );
      const lockedIndex = [0, 1, 2].find(
        (index) => (present & locked & (1 << index)) !== 0,
      );
      const nearest = [3, 2, 1, 0].find(
        (index) => (present & (1 << index)) !== 0,
      );
      expect(resolveSetting(definition, overrides)).toBe(
        lockedIndex ?? nearest ?? false,
      );
    }
  }
});

test('tính năng phụ thuộc chỉ bật khi đủ điều kiện', () => {
  const definition = toggle(true, 'Nhãn', 'Mô tả', ['platform'], ['test'], {
    requires: ['provider', 'outbound'],
  });
  expect(resolveSetting(definition, [])).toBe(false);
  expect(resolveSetting(definition, [], undefined, new Set(['provider']))).toBe(
    false,
  );
  expect(
    resolveSetting(
      definition,
      [],
      undefined,
      new Set(['provider', 'outbound']),
    ),
  ).toBe(true);
});
