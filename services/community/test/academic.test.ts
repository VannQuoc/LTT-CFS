import { randomUUID } from 'node:crypto';
import {
  academicRoutes,
  identityInternalRegistration,
  settingsRegistry,
} from '@ltt/contracts';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import {
  classGrade,
  cohortFor,
} from '../src/modules/groups/infrastructure/academic.js';
import type { Academics } from '../src/modules/groups/infrastructure/academic.js';
import { registerAcademicRoutes } from '../src/modules/groups/http/academic-routes.js';

it('tính khoá theo ranh giới năm học Việt Nam và tham số registry', () => {
  const start = { month: 9, day: 1 };
  expect(cohortFor(10, new Date('2026-08-31T16:59:59Z'), start, 1968, 12)).toBe(
    'K60',
  );
  expect(cohortFor(10, new Date('2026-08-31T17:00:00Z'), start, 1968, 12)).toBe(
    'K61',
  );
  expect(cohortFor(12, new Date('2026-12-19Z'), start, 1968, 12)).toBe('K59');
  expect(
    cohortFor(10, new Date('2026-08-31Z'), { month: 8, day: 1 }, 1900, 12),
  ).toBe('K129');
  expect(
    classGrade(
      '10A1',
      settingsRegistry['community.academic.gradePrefixes'].default,
    ),
  ).toBe(10);
  expect(
    classGrade(
      'khác',
      settingsRegistry['community.academic.gradePrefixes'].default,
    ),
  ).toBeNull();
  expect(
    settingsRegistry['community.academic.yearStart'].schema.safeParse({
      month: 9,
      day: 31,
    }).success,
  ).toBe(false);
  expect(
    settingsRegistry['community.academic.yearStart'].schema.safeParse({
      month: 8,
      day: 31,
    }).success,
  ).toBe(true);
});

it('lựa chọn lớp chỉ cho khối hợp lệ, không nhận đồng thời id và tên', () => {
  const base = {
    email: 'test@example.test',
    password: 'mật-khẩu-thử',
    displayName: 'Bạn',
    birthDate: '2009-01-01',
    schoolName: 'Trường',
    source: '192.0.2.1',
  };
  expect(
    identityInternalRegistration.safeParse({
      ...base,
      grade: 10,
      className: '10A1',
    }).success,
  ).toBe(true);
  expect(
    identityInternalRegistration.safeParse({ ...base, grade: 9 }).success,
  ).toBe(false);
  expect(
    identityInternalRegistration.safeParse({
      ...base,
      className: '10A1',
      classId: randomUUID(),
    }).success,
  ).toBe(false);
  expect(
    academicRoutes.change.body.safeParse({
      schoolId: randomUUID(),
      userId: randomUUID(),
      className: '10A1',
    }).success,
  ).toBe(false);
});

it('liệt kê lớp không cần phiên; đọc/đổi lớp luôn dùng người từ phiên và từ chối userId giả', async () => {
  const user = randomUUID(),
    schoolId = randomUUID(),
    classId = randomUUID();
  const state = { grade: 10, cohort: 'K61', class: null };
  const store = {
    read: vi.fn(async () => state),
    change: vi.fn(async () => ({ ...state, pendingClassId: classId })),
    classes: vi.fn(async () => ({
      items: [{ id: classId, name: '10A1', grade: 10 }],
      nextCursor: null,
    })),
  } as unknown as Academics;
  const app = await createServiceApp(
    {
      routes(server) {
        registerAcademicRoutes(
          server,
          {
            verifyService: async (token) =>
              token === 'gateway' ? 'gateway' : undefined,
            verifyAccess: async (token) =>
              token === 'jwt' ? { userId: user } : undefined,
          },
          store,
        );
      },
      async initialize() {},
      async isReady() {
        return true;
      },
      async stop() {},
      async close() {},
    },
    createLogger('info', { write() {} }),
  );
  const headers = { 'x-service-token': 'gateway', authorization: 'Bearer jwt' };
  try {
    expect(
      (
        await app.server.inject({
          url: academicRoutes.classes.path.replace(':schoolId', schoolId),
          headers: { 'x-service-token': 'gateway' },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.server.inject({
          url: academicRoutes.me.path,
          headers: { 'x-service-token': 'gateway' },
        })
      ).statusCode,
    ).toBe(401);
    expect(
      (await app.server.inject({ url: academicRoutes.me.path, headers }))
        .statusCode,
    ).toBe(200);
    expect(store.read).toHaveBeenCalledWith(user);
    expect(
      (
        await app.server.inject({
          method: 'PUT',
          url: academicRoutes.change.path,
          headers,
          payload: { schoolId, classId, userId: randomUUID() },
        })
      ).statusCode,
    ).toBe(400);
    expect(store.change).not.toHaveBeenCalled();
    expect(
      (
        await app.server.inject({
          method: 'PUT',
          url: academicRoutes.change.path,
          headers,
          payload: { schoolId, classId },
        })
      ).statusCode,
    ).toBe(200);
    expect(store.change).toHaveBeenCalledWith(user, schoolId, { classId });
  } finally {
    await app.close();
  }
});
