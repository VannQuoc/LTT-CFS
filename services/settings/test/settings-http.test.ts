import { randomUUID } from 'node:crypto';
import { p1Failure, settingsRoutes } from '@ltt/contracts';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import type { SettingsStore } from '../src/modules/settings/application/ports.js';
import { ChangeSetting } from '../src/modules/settings/application/change-setting.js';
import { registerSettingsRoutes } from '../src/modules/settings/http/routes.js';
import { SettingsAccessError } from '../src/modules/settings/infrastructure/authorization.js';
import { SettingsFailure } from '../src/modules/settings/domain/state.js';

it('kiểm tra quyền, phiên bản, schema và xác nhận trước khi ghi', async () => {
  const change = vi.fn<SettingsStore['change']>(
    async (_address, version, _audit, decide) => {
      if (version !== 0) throw new SettingsFailure(412, 'version_mismatch');
      return {
        version: 1,
        override: await decide(async () => ({ value: '', locked: false })),
      };
    },
  );
  const id = randomUUID();
  const useCase = new ChangeSetting(
    { change, history: async () => [] },
    new Set(),
  );
  const scope = vi.fn(async () => {
    throw new SettingsAccessError('p1.forbidden');
  });
  const app = await createServiceApp(
    {
      initialize: async () => {},
      isReady: async () => true,
      stop: async () => {},
      close: async () => {},
      routes: (server) =>
        registerSettingsRoutes(server, {
          useCase,
          operatorToken: 'operator-token',
          syncPreferences: async () => true,
          environment: 'dev',
          status: async () => [],
          store: {
            batch: async () => [],
            previewImport: vi.fn(),
            confirmImport: vi.fn(),
            snapshot: async () => [],
            historyPage: async () => ({ items: [], nextCursor: null }),
            history: async () => [],
          },
          prefs: {
            read: async () => ({ version: 0, values: {} }),
            change: async () => ({ version: 1, values: {} }),
          },
          auth: {
            async verifyService(token) {
              return token === 'gateway' ? 'gateway' : undefined;
            },
            async authenticate(authorization, admin) {
              if (!authorization)
                throw new SettingsAccessError('p1.invalid_session');
              if (admin && authorization === 'Bearer stale')
                throw new SettingsAccessError('p1.reauth_required');
              if (admin && authorization !== 'Bearer admin')
                throw new SettingsAccessError('p1.forbidden');
              return id;
            },
            scope,
          },
        }),
    },
    createLogger('silent'),
  );
  try {
    const banner = settingsRoutes.platform.change.path.replace(
      ':key',
      'ops.maintenance.banner',
    );
    const upload = settingsRoutes.platform.change.path.replace(
      ':key',
      'ops.uploads',
    );
    const put = (url: string, payload: object, authorization?: string) =>
      app.server.inject({
        method: 'PUT',
        url,
        payload,
        headers: {
          'x-service-token': 'gateway',
          ...(authorization && { authorization }),
        },
      });
    const valid = { version: 0, mutation: { action: 'set', value: 'Mới' } };
    expect((await put(banner, valid)).statusCode).toBe(401);
    expect((await put(banner, valid, 'Bearer stale')).json()).toEqual(
      p1Failure('p1.reauth_required'),
    );
    expect((await put(banner, valid, 'Bearer member')).statusCode).toBe(403);
    expect(
      (
        await put(
          upload,
          { version: 0, mutation: { action: 'set', value: false } },
          'Bearer admin',
        )
      ).statusCode,
    ).toBe(400);
    expect(
      (await put(banner, { mutation: valid.mutation }, 'Bearer admin'))
        .statusCode,
    ).toBe(400);
    expect(
      (
        await put(
          banner,
          { version: 0, mutation: { ...valid.mutation, value: true } },
          'Bearer admin',
        )
      ).statusCode,
    ).toBe(400);
    expect(change).not.toHaveBeenCalled();
    expect((await put(banner, valid, 'Bearer admin')).json()).toEqual({
      version: 1,
      override: { value: 'Mới', locked: false },
    });
    expect(
      (await put(banner, { ...valid, version: 1 }, 'Bearer admin')).json(),
    ).toEqual(p1Failure('p1.conflict'));
    const group = settingsRoutes.group.change.path
      .replace(':scopeId', id)
      .replace(':key', 'group.posts.anonymous');
    const groupWrite = {
      ...valid,
      mutation: { ...valid.mutation, value: true },
    };
    expect((await put(group, groupWrite, 'Bearer member')).statusCode).toBe(
      403,
    );
    expect(scope).toHaveBeenCalledWith(id, 'group', id, expect.any(String));
    expect(
      (
        await app.server.inject({
          url: '/internal/v1/settings/platform/ops.maintenance.banner/history',
          headers: { authorization: 'Bearer operator-token' },
          remoteAddress: '10.0.0.1',
        })
      ).statusCode,
    ).toBe(401);
  } finally {
    await app.close();
  }
});
