import { describe, expect, it } from 'vitest';
import {
  defineInternalRoutes,
  internalRoutes,
} from '../src/internal-routes.js';

const route = {
  target: 'settings',
  method: 'PUT',
  path: '/internal/v1/admin/settings/platform/values/:key',
  permission: 'SYSTEM_ADMIN',
  callers: ['gateway'],
} as const;

describe('ma trận gọi nội bộ', () => {
  it.each([
    route.path,
    '/internal/v1/admin/settings/platform/values/:name',
  ] as const)('từ chối hai khai báo cùng tuyến %s', (path) => {
    expect(() => defineInternalRoutes([route, { ...route, path }])).toThrow(
      'Tuyến nội bộ trùng',
    );
  });

  it('từ chối khai báo trùng subject NATS và trùng bên gọi', () => {
    const request = {
      target: 'settings',
      subject: 'req.settings.lookup',
      permission: 'SYSTEM',
      callers: ['gateway'],
    };
    expect(() => defineInternalRoutes([request, request])).toThrow(
      'Tuyến nội bộ trùng',
    );
    expect(() =>
      defineInternalRoutes([{ ...route, callers: ['gateway', 'gateway'] }]),
    ).toThrow('Bên gọi nội bộ trùng');
  });

  it('khớp chính xác subject của tuyến NATS', () => {
    const request = {
      target: 'settings',
      subject: 'req.settings.lookup',
      permission: 'SYSTEM',
      callers: ['gateway'],
    };
    const registry = defineInternalRoutes([request]);
    expect(registry.allows('settings', request, 'gateway')).toBe(true);
    expect(
      registry.allows('settings', { subject: 'req.settings.other' }, 'gateway'),
    ).toBe(false);
  });

  it.each([
    ['platform', 'SYSTEM_ADMIN'],
    ['school/:scopeId', 'MANAGE_SCHOOL_SETTINGS'],
    ['group/:scopeId', 'MANAGE_GROUP'],
  ] as const)(
    'cho gateway gọi các tuyến settings %s theo cờ quyền',
    (suffix, permission) => {
      const path = `/internal/v1/admin/settings/${suffix}` as const;
      for (const endpoint of [
        { method: 'GET', path },
        { method: 'PUT', path: `${path}/values/:key` },
        { method: 'GET', path: `${path}/history` },
      ] as const) {
        expect(internalRoutes.routes).toContainEqual({
          ...endpoint,
          target: 'settings',
          permission,
          callers: ['gateway'],
        });
        expect(internalRoutes.allows('settings', endpoint, 'gateway')).toBe(
          true,
        );
        expect(internalRoutes.allows('settings', endpoint, 'sample')).toBe(
          false,
        );
        expect(internalRoutes.allows('sample', endpoint, 'gateway')).toBe(
          false,
        );
      }
    },
  );

  it('từ chối tuyến mẫu, phương thức khác và tuyến chưa đăng ký', () => {
    expect(
      internalRoutes.allows(
        'sample',
        { method: 'PUT', path: '/internal/v1/records/:id' },
        'gateway',
      ),
    ).toBe(false);
    expect(
      internalRoutes.allows(
        'settings',
        { ...route, method: 'DELETE' },
        'gateway',
      ),
    ).toBe(false);
    expect(
      internalRoutes.allows(
        'settings',
        { ...route, path: '/internal/v1/settings/unknown' },
        'gateway',
      ),
    ).toBe(false);
  });
});
