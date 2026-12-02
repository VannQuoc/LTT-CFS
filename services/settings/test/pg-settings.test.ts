import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import { expect, it, vi } from 'vitest';
import type { Address } from '../src/modules/settings/application/ports.js';
import type { Override, Value } from '../src/modules/settings/domain/state.js';
import { PgSettingsStore } from '../src/modules/settings/infrastructure/pg-settings.js';

const sensitive = 'media.scanner.sensitiveThreshold';
const restricted = 'media.scanner.restrictedThreshold';
const school = '70ef0c4f-017c-4a8e-b30d-ba02d81115d5';
const audit = { actorId: school, requestId: school, reason: 'kiểm tra' };
const platform: Address = {
  layer: 'config',
  key: sensitive,
  scope: 'platform',
};
const schoolRestricted: Address = {
  layer: 'config',
  key: restricted,
  scope: 'school',
  scopeId: school,
};
type Threshold = { key: string; scopeId: string; value: Value };

function storeWith(rows: Threshold[], current?: Value, oldValue?: Value) {
  const execute = vi.fn<DbSession['execute']>().mockResolvedValue([]);
  execute.mockResolvedValueOnce([]);
  execute.mockResolvedValueOnce(
    current === undefined
      ? []
      : [{ value: current, version: 2, deleted: false, locked: false }],
  );
  if (oldValue !== undefined) {
    execute.mockResolvedValueOnce([
      { value: oldValue, deleted: false, locked: false },
    ]);
  }
  execute.mockResolvedValueOnce(rows);
  const session: DbSession = { execute: execute as DbSession['execute'] };
  const database: ServiceDatabase = {
    ...session,
    transaction: (run) => run(session),
    listen: async () => async () => {},
    close: async () => {},
  };
  return { store: new PgSettingsStore(database), execute };
}

it('từ chối thay đổi cấp hệ thống nếu phá cặp ngưỡng có hiệu lực của một trường', async () => {
  const { store, execute } = storeWith([
    { key: restricted, scopeId: school, value: 0.75 },
  ]);
  await expect(
    store.change(platform, 0, audit, async () => ({
      value: 0.8,
      locked: false,
    })),
  ).rejects.toMatchObject({ status: 400, code: 'invalid_value' });
  expect(execute).toHaveBeenCalledTimes(3);
});

it.each(['delete', 'rollback'] as const)(
  'từ chối %s nếu ngưỡng sau thao tác không hợp lệ',
  async (action) => {
    const { store, execute } = storeWith(
      [
        { key: sensitive, scopeId: school, value: 0.9 },
        { key: restricted, scopeId: school, value: 0.95 },
      ],
      0.95,
      action === 'rollback' ? 0.8 : undefined,
    );
    await expect(
      store.change(
        schoolRestricted,
        2,
        audit,
        async (historical): Promise<Override> => {
          if (action === 'delete') return { deleted: true };
          const previous = await historical(1);
          if (!previous) throw new Error('Thiếu phiên bản trong fixture.');
          return previous;
        },
      ),
    ).rejects.toMatchObject({ status: 400, code: 'invalid_value' });
    expect(execute).toHaveBeenCalledTimes(action === 'delete' ? 3 : 4);
  },
);

it('giữ override null của trường khi tính giá trị có hiệu lực', async () => {
  const { store } = storeWith([
    { key: sensitive, scopeId: '', value: 0.8 },
    { key: sensitive, scopeId: school, value: null },
  ]);
  await expect(
    store.change(schoolRestricted, 0, audit, async () => ({
      value: 0.75,
      locked: false,
    })),
  ).resolves.toEqual({ version: 1, override: { value: 0.75, locked: false } });
});
