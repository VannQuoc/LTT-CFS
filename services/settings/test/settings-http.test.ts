import { randomUUID } from 'node:crypto';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import type { SettingsStore } from '../src/modules/settings/application/ports.js';
import { ChangeSetting } from '../src/modules/settings/application/change-setting.js';
import { registerSettingsRoutes } from '../src/modules/settings/http/routes.js';

it('bắt buộc quyền, If-Match, schema và xác nhận trước khi mở giao dịch', async () => {
  const change = vi.fn<SettingsStore['change']>(
    async (_address, version, _audit, decide) => ({
      version: version + 1,
      override: await decide(async () => ({ value: '', locked: false })),
    }),
  );
  const id = randomUUID();
  const token = 'test-token';
  const useCase = new ChangeSetting(
    { change, history: async () => [] },
    async (actor, permission) =>
      actor.id === id && permission === 'PLATFORM_ADMIN',
    new Set(),
  );
  const app = await createServiceApp(
    {
      initialize: async () => {},
      isReady: async () => true,
      stop: async () => {},
      close: async () => {},
      routes: (server) =>
        registerSettingsRoutes(server, useCase, { id, token }),
    },
    createLogger('silent'),
  );
  try {
    const banner = '/internal/v1/settings/platform/ops.maintenance.banner';
    const uploads = '/internal/v1/settings/platform/ops.uploads';
    const put = (
      url: string,
      body: object,
      headers: Record<string, string> = {},
    ) => app.server.inject({ method: 'PUT', url, payload: body, headers });
    const auth = { authorization: `Bearer ${token}` };
    const match = { ...auth, 'if-match': '"0"' };

    expect(
      (await put(banner, { action: 'set', value: 'Mới' })).statusCode,
    ).toBe(401);
    expect(
      (await put(banner, { action: 'set', value: 'Mới' }, auth)).statusCode,
    ).toBe(428);
    expect(
      (await put(uploads, { action: 'set', value: false }, match)).json(),
    ).toEqual({ code: 'confirmation_required' });
    expect(
      (await put(banner, { action: 'set', value: 1 }, match)).json(),
    ).toEqual({ code: 'invalid_value' });
    expect(change).not.toHaveBeenCalled();
    expect(
      (await put(banner, { action: 'set', value: 'Mới' }, match)).headers.etag,
    ).toBe('"1"');
    const rollback = await put(
      banner,
      { action: 'rollback', version: 1 },
      { ...auth, 'if-match': '"1"' },
    );
    expect(rollback.json()).toEqual({
      version: 2,
      override: { value: '', locked: false },
    });
  } finally {
    await app.close();
  }
});
