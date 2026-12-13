import { randomUUID } from 'node:crypto';
import { permissionBit } from '@ltt/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import { createSettingsAuthorization } from '../src/modules/settings/infrastructure/authorization.js';

vi.mock('@ltt/service-kit', () => ({
  captureTrace: () => ({}),
  createAccessTokenVerifier: () => async (userId: string) => ({ userId }),
  createServiceTokenSigner: () => () => 'service-token',
  createServiceTokenVerifier: () => async () => 'gateway',
}));

afterEach(() => vi.unstubAllGlobals());

it('tách kiểm duyệt, quản trị trường, quản trị nhóm và quản trị hệ thống', async () => {
  const mod = randomUUID();
  const schoolAdmin = randomUUID();
  const groupManager = randomUUID();
  const platformAdmin = randomUUID();
  const school = randomUUID();
  const group = randomUUID();
  const outsiderSchool = randomUUID();
  const requestId = randomUUID();
  vi.stubGlobal(
    'fetch',
    async (url: URL, init: { headers: Record<string, string> }) => {
      if (url.hostname === 'identity') {
        const admin = init.headers.authorization === 'Bearer ' + platformAdmin;
        return Response.json({
          systemAdmin: admin,
          verified: admin,
          freshMfa: true,
        });
      }
      const actor = url.searchParams.get('userId');
      const scope = url.searchParams.get('groupId');
      const flags =
        scope === school
          ? actor === mod
            ? permissionBit.MODERATE_REPORTS |
              permissionBit.MODERATE_PLACES |
              permissionBit.MANAGE_POSTS
            : actor === schoolAdmin
              ? permissionBit.MANAGE_SCHOOL_SETTINGS |
                permissionBit.MANAGE_GROUP
              : 0n
          : scope === group && actor === groupManager
            ? permissionBit.MANAGE_GROUP
            : 0n;
      return Response.json({
        permissions: String(flags),
        member: Boolean(flags),
        scope: { type: scope === group ? 'club' : 'school', schoolId: school },
      });
    },
  );
  const auth = createSettingsAuthorization(
    { SERVICE_SIGNING_KEY: 'fixture' } as Parameters<
      typeof createSettingsAuthorization
    >[0],
    async () => undefined,
  );
  const forbidden = { code: 'p1.forbidden' };
  for (const user of [mod, schoolAdmin, groupManager]) {
    await expect(
      auth.authenticate('Bearer ' + user, true, requestId),
    ).rejects.toMatchObject(forbidden);
  }
  await expect(
    auth.authenticate('Bearer ' + platformAdmin, true, requestId),
  ).resolves.toBe(platformAdmin);
  await expect(
    auth.scope(mod, 'school', school, requestId),
  ).rejects.toMatchObject(forbidden);
  await expect(
    auth.scope(mod, 'group', group, requestId),
  ).rejects.toMatchObject(forbidden);
  await expect(
    auth.scope(schoolAdmin, 'school', school, requestId),
  ).resolves.toEqual({ schoolId: school });
  await expect(
    auth.scope(schoolAdmin, 'school', outsiderSchool, requestId),
  ).rejects.toMatchObject(forbidden);
  await expect(
    auth.scope(schoolAdmin, 'group', school, requestId),
  ).rejects.toMatchObject(forbidden);
  await expect(
    auth.scope(groupManager, 'group', group, requestId),
  ).resolves.toMatchObject({ schoolId: school });
  await expect(
    auth.scope(groupManager, 'school', group, requestId),
  ).rejects.toMatchObject(forbidden);
});
