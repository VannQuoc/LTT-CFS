import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  hasPermission,
  permissionBit,
  permissionSets,
  settingsRegistry,
} from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import type { SettingsClient } from '@ltt/service-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { CampusFailure } from '../../src/application/failure.js';
import { registerCampusRoutes } from '../../src/http/routes.js';
import { registerEvidence } from '../../src/infrastructure/evidence.js';
import type { createUpstream } from '../../src/infrastructure/upstream.js';

export async function fixture(cleanup: AsyncDisposableStack, postgis = false) {
  const pg = await startPostgres(
    postgis ? 'ltt-campus-postgres:test' : undefined,
  );
  cleanup.defer(async () => {
    await pg.stop();
  });
  const db = openPostgres({
    connectionString: `postgres://ltt:test-only@${portOf(pg, 5432)}/ltt`,
    maxConnections: 2,
    maxWaiting: 8,
    timeoutMs: 5000,
    idleTimeoutMs: 10000,
  });
  cleanup.defer(() => db.close());
  if (postgis) await db.execute(sql`CREATE EXTENSION postgis`);
  const files = [
    '0000_campus.sql',
    '0003_basemaps.sql',
    ...(postgis ? ['0001_places.sql', '0002_search.sql'] : []),
    '0004_timetable.sql',
    '0005_school_news.sql',
    '0006_map_audit.sql',
    ...(postgis ? ['0007_place_archive.sql'] : []),
  ];
  for (const name of files)
    await db.execute(
      sql.raw(
        await readFile(
          new URL(`../../src/db/migrations/${name}`, import.meta.url),
          'utf8',
        ),
      ),
    );
  const school = randomUUID();
  const otherSchool = randomUUID();
  const student = randomUUID();
  const classmate = randomUUID();
  const classroom = randomUUID();
  const outsider = randomUUID();
  const admin = randomUUID();
  const mod = randomUUID();
  const studentBits =
    permissionBit.VIEW_SPACE |
    permissionBit.COMMENT |
    permissionBit.POST |
    permissionBit.POST_ANONYMOUS;
  const members = new Map<string, bigint>([
    [student, studentBits],
    [classmate, studentBits],
    [admin, permissionSets.all],
    [mod, studentBits | permissionBit.MODERATE_PLACES],
  ]);
  const purged: string[] = [];
  const auth: ReturnType<typeof createUpstream> = {
    verifyService: async (token: string) => token,
    permissions: async (id: string, place: string) => {
      const bits = place === school ? members.get(id) : undefined;
      if (bits === undefined) throw new CampusFailure('p1.not_found');
      return bits;
    },
    async authenticate(userId, _requestId, scope, flag) {
      const bits = await auth.permissions(userId, scope, _requestId);
      if (!hasPermission(bits, flag)) throw new CampusFailure('p1.forbidden');
      return { userId, bits };
    },
    reservePhotos: async () => {},
    basemapUploads: async ({ schoolId, buildId, files }) => ({
      baseUrl: `https://cdn.example/basemap/${schoolId}/${buildId}`,
      uploads: files.map((file) => ({
        path: file.path,
        url: `https://r2.example/${file.path}`,
      })),
    }),
    basemapDelete: async (schoolId, buildId) => {
      purged.push(`${schoolId}/${buildId}`);
    },
    loadPhotos: async () => [],
    classes: async ({ schoolId, actorId, classId, roster }) => ({
      classes:
        schoolId === school &&
        (!classId || classId === classroom) &&
        (classId || actorId === student)
          ? [{ id: classroom, name: '10A1', member: actorId === student }]
          : [],
      ...(roster && { recipients: [student] }),
    }),
    schoolNewsAccount: async (actor, scope) =>
      actor === admin && scope === school,
    saveTimetableOriginal: async () => ({ accepted: true }),
    downloadTimetable: async () => ({
      url: 'https://bucket.example/private.csv',
    }),
    reviewerNames: async (_school, ids) =>
      new Map(ids.map((id) => [id, 'Tên công khai'])),
  };
  const settings: Pick<SettingsClient, 'get'> = {
    get: (key) =>
      (key === 'release.campus' ||
      key === 'campus.timetable.enabled' ||
      key === 'campus.timetable.csvEnabled' ||
      key === 'campus.timetable.xlsxEnabled' ||
      key === 'campus.news.enabled'
        ? true
        : settingsRegistry[key].default) as never,
  };
  const lines: string[] = [];
  const app = await createServiceApp(
    {
      routes(server) {
        registerCampusRoutes(server, db, settings, auth);
        registerEvidence(server, db, auth);
      },
      async initialize() {},
      async isReady() {
        return true;
      },
      async stop() {},
      async close() {},
    },
    createLogger('info', { write: (line) => lines.push(line) }),
  );
  cleanup.defer(() => app.close());
  const http = app.server;
  const request = (
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    user = student,
    body?: object,
    scope = school,
  ) =>
    http.inject({
      method,
      url: `/internal/v1/campus/${scope}${path}`,
      headers: {
        authorization: user,
        'x-service-token': 'gateway',
      },
      ...(body && { payload: body }),
    });
  const evidence = (path: string, payload: object) =>
    http.inject({
      method: 'POST',
      url: `/internal/holds${path}`,
      headers: { 'x-service-token': 'moderation' },
      payload,
    });
  const guestPlace = (scope: string, id: string) =>
    http.inject({
      method: 'GET',
      url: `/internal/v1/campus/${scope}/guest-places/${id}`,
      headers: { 'x-service-token': 'gateway' },
    });
  return {
    classroom,
    db,
    request,
    evidence,
    guestPlace,
    school,
    otherSchool,
    student,
    classmate,
    outsider,
    admin,
    mod,
    lines,
    purged,
  };
}
