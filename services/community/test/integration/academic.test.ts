import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { newGroup } from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { beforeAll, expect, it } from 'vitest';
import { exportProjection } from '../../src/export-projection.js';
import { PgProfiles } from '../../src/modules/accounts/infrastructure/pg-profiles.js';
import { PgAudience } from '../../src/modules/audience/infrastructure/pg-audience.js';
import { Groups } from '../../src/modules/groups/application/groups.js';
import {
  Academics,
  defaultAcademicSettings,
} from '../../src/modules/groups/infrastructure/academic.js';
import { PgGroups } from '../../src/modules/groups/infrastructure/pg-groups.js';
import { TestGroupSettings } from '../group-settings.js';
import { grantSignupSchool } from '../../src/modules/groups/infrastructure/signup-school-grants.js';
import { eraseUser } from '../../src/modules/erasure/infrastructure/pg-erasure.js';

let db: ReturnType<typeof openPostgres>;
beforeAll(async () => {
  const cleanup = new AsyncDisposableStack();
  try {
    const pg = await startPostgres();
    cleanup.defer(async () => {
      await pg.stop();
    });
    db = openPostgres({
      connectionString: `postgres://ltt:test-only@${portOf(pg, 5432)}/ltt`,
      maxConnections: 8,
      maxWaiting: 32,
      timeoutMs: 5000,
      idleTimeoutMs: 1000,
    });
    cleanup.defer(() => db.close());
    const dir = new URL('../../src/db/migrations/', import.meta.url);
    for (const file of (await readdir(dir))
      .filter((x) => x.endsWith('.sql'))
      .sort()) {
      await db.transaction((tx) => tx.execute(sql.raw(reads.get(file)!)));
    }
    return () => cleanup.disposeAsync();
  } catch (error) {
    await cleanup.disposeAsync();
    throw error;
  }
}, 180000);
const dir = new URL('../../src/db/migrations/', import.meta.url);
const reads = new Map(
  await Promise.all(
    (await readdir(dir))
      .filter((x) => x.endsWith('.sql'))
      .map(
        async (file) =>
          [file, await readFile(new URL(file, dir), 'utf8')] as const,
      ),
  ),
);

async function setup(automatic = false) {
  const academics = new Academics(db, (key, context) =>
    key === 'community.academic.joinPolicy'
      ? ((automatic ? 'automatic' : 'approval') as never)
      : defaultAcademicSettings(key, context),
  );
  const settings = new TestGroupSettings();
  const groups = new Groups(
    new PgGroups(db, undefined, async (tx, user, group) => {
      await academics.sync(tx, user, group);
    }),
    settings,
    async () => true,
  );
  const owner = randomUUID(),
    user = randomUUID();
  const school = await groups.createSchool(owner, {
    name: 'Trường ' + randomUUID(),
    ownerUserId: owner,
  });
  const room = await groups.createGroup(
    owner,
    newGroup.parse({ name: '10A1', type: 'class', parentId: school.id }),
  );
  return { academics, groups, owner, user, school, room };
}

it('lưu lựa chọn trước tư cách trường, duyệt lớp rồi mới hiện lớp; không cho đổi sang trường khác', async () => {
  const { academics, groups, owner, user, school, room } = await setup();
  const event = {
    event_id: randomUUID(),
    entity_id: user,
    version: 1,
    payload: {
      userId: user,
      academic: {
        schoolName: 'Tên nhập tự do không cấp tư cách trường',
        grade: 10,
        classId: room.id,
      },
    },
  };
  await grantSignupSchool(db, event, academics);
  await grantSignupSchool(db, event, academics);
  expect((await academics.read(user)).class).toBeNull();
  expect(
    await db.execute(sql`SELECT 1 FROM memberships WHERE user_id=${user}`),
  ).toEqual([]);
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`INSERT INTO memberships(group_id,user_id) VALUES (${school.id},${user})`,
    );
    await academics.sync(tx, user, school.id);
  });
  const [request] = await db.execute<{ id: string }>(
    sql`SELECT id FROM join_requests WHERE user_id=${user} AND group_id=${room.id} AND status='pending'`,
  );
  expect(request).toBeDefined();
  expect((await academics.read(user)).class).toBeNull();
  await groups.decide(owner, request!.id, 'approved');
  expect(
    await db.execute(
      sql`SELECT status FROM join_requests WHERE id=${request!.id}`,
    ),
  ).toEqual([{ status: 'approved' }]);
  expect(await academics.read(user)).toMatchObject({
    grade: 10,
    class: { id: room.id, name: '10A1' },
  });
  expect(await db.execute(exportProjection(user).academic)).toHaveLength(1);
  await expect(
    academics.change(user, randomUUID(), { classId: room.id }),
  ).rejects.toMatchObject({ code: 'p1.forbidden' });
  await expect(
    academics.change(user, school.id, { className: 'không có' }),
  ).rejects.toMatchObject({ code: 'p1.invalid_request' });
  expect((await academics.classes(school.id)).items).toEqual([
    { id: room.id, name: '10A1', grade: 10 },
  ]);
  await eraseUser(db, {
    event_id: randomUUID(),
    entity_id: user,
    version: 1,
    payload: { userId: user },
  });
  await grantSignupSchool(db, { ...event, event_id: randomUUID() }, academics);
  expect(await db.execute(exportProjection(user).academic)).toEqual([]);
});

it('tự vào chỉ khi cả chính sách cấu hình và lớp cho phép; chặn lớp cấm và tên mơ hồ', async () => {
  const { academics, groups, owner, user, school, room } = await setup(true);
  await db.execute(
    sql`INSERT INTO memberships(group_id,user_id) VALUES (${school.id},${user})`,
  );
  await db.execute(
    sql`UPDATE groups SET join_policy='open' WHERE id=${room.id}`,
  );
  expect(
    await academics.change(user, school.id, { className: '10A1' }),
  ).toMatchObject({ pendingClassId: null, class: { id: room.id } });
  await db.execute(
    sql`UPDATE memberships SET status='banned' WHERE user_id=${user} AND group_id=${room.id}`,
  );
  await expect(
    academics.change(user, school.id, { classId: room.id }),
  ).rejects.toMatchObject({ code: 'p1.invalid_request' });
  const other = randomUUID();
  await db.execute(
    sql`INSERT INTO memberships(group_id,user_id) VALUES (${school.id},${other})`,
  );
  await db.execute(
    sql`UPDATE groups SET join_policy='invite_only' WHERE id=${room.id}`,
  );
  await expect(
    academics.change(other, school.id, { classId: room.id }),
  ).rejects.toMatchObject({ code: 'p1.forbidden' });
  await groups.createGroup(
    owner,
    newGroup.parse({ name: '10A1', type: 'class', parentId: school.id }),
  );
  await expect(
    academics.change(other, school.id, { className: '10A1' }),
  ).rejects.toMatchObject({ code: 'p1.invalid_request' });
  await db.execute(
    sql`UPDATE groups SET join_policy='request_approval' WHERE id=${room.id}`,
  );
  for (let index = 0; index < 3; index++)
    await db.execute(
      sql`INSERT INTO join_requests(group_id,user_id,status,decided_at) VALUES (${room.id},${other},'rejected',clock_timestamp())`,
    );
  await expect(
    academics.change(other, school.id, { classId: room.id }),
  ).rejects.toMatchObject({ code: 'p1.conflict' });
});

it('đổi lớp giữ lớp hiện tại trong khi chờ, huỷ yêu cầu cũ và chỉ thay lớp khi được duyệt', async () => {
  const { academics, groups, owner, user, school, room } = await setup(true);
  await db.execute(
    sql`INSERT INTO memberships(group_id,user_id) VALUES (${school.id},${user})`,
  );
  await db.execute(
    sql`UPDATE groups SET join_policy='open' WHERE id=${room.id}`,
  );
  await academics.change(user, school.id, { classId: room.id });
  const next = await groups.createGroup(
    owner,
    newGroup.parse({ name: '11A1', type: 'class', parentId: school.id }),
  );
  expect(
    await academics.change(user, school.id, { classId: next.id }),
  ).toMatchObject({
    grade: 10,
    class: { id: room.id },
    pendingClassId: next.id,
  });
  await academics.change(user, school.id, { classId: room.id });
  expect(
    await db.execute(
      sql`SELECT 1 FROM join_requests WHERE user_id=${user} AND status='pending'`,
    ),
  ).toEqual([]);
  await academics.change(user, school.id, { classId: next.id });
  const [request] = await db.execute<{ id: string }>(
    sql`SELECT id FROM join_requests WHERE user_id=${user} AND group_id=${next.id} AND status='pending'`,
  );
  await groups.decide(owner, request!.id, 'approved');
  expect(await academics.read(user)).toMatchObject({
    grade: 11,
    class: { id: next.id },
  });
  expect(
    await db.execute(
      sql`SELECT 1 FROM memberships WHERE user_id=${user} AND group_id=${room.id}`,
    ),
  ).toEqual([]);
});

it('khối/khoá/lớp mặc định chỉ chủ hồ sơ; chính sách school/public và chặn được thực thi', async () => {
  const { academics, user, school, room } = await setup(true);
  const viewer = randomUUID(),
    account = randomUUID(),
    handle = 's' + randomUUID().replaceAll('-', '').slice(0, 20);
  await db.execute(
    sql`INSERT INTO memberships(group_id,user_id) VALUES (${school.id},${user}),(${school.id},${viewer})`,
  );
  await db.execute(
    sql`UPDATE groups SET join_policy='open' WHERE id=${room.id}`,
  );
  await academics.change(user, school.id, { classId: room.id });
  await db.execute(
    sql`INSERT INTO accounts(id,type,user_id,handle,display_name) VALUES (${account},'personal',${user},${handle},'Bạn')`,
  );
  let privacy: 'self' | 'school' | 'public' = 'self';
  let cohort: 'everyone' | 'off' = 'everyone';
  const profiles = new PgProfiles(
    db,
    async () => ({
      visibility: 'public',
      socialLinks: 'self',
      schoolInfo: privacy,
      cohort,
    }),
    () => true,
    (id) => academics.read(id),
  );
  expect(await profiles.read(handle, user)).toHaveProperty('grade', 10);
  expect(await profiles.read(handle, viewer)).not.toHaveProperty('grade');
  privacy = 'school';
  expect(await profiles.read(handle, viewer)).toHaveProperty('grade', 10);
  expect(await profiles.read(handle, null)).not.toHaveProperty('grade');
  privacy = 'public';
  expect(await profiles.read(handle, null)).toHaveProperty('grade', 10);
  cohort = 'off';
  expect(await profiles.read(handle, viewer)).not.toHaveProperty('cohort');
  expect(await profiles.read(handle, viewer)).toHaveProperty('class');
  await db.execute(
    sql`INSERT INTO blocks(blocker_user_id,blocked_user_id) VALUES (${user},${viewer})`,
  );
  await expect(profiles.read(handle, viewer)).rejects.toMatchObject({
    code: 'p1.not_found',
  });
});

it('nguồn feed là follow đã duyệt và bạn bè; bỏ pending, chặn, tắt tiếng và tài khoản ngừng hoạt động', async () => {
  const viewer = randomUUID();
  const users = Array.from({ length: 5 }, () => randomUUID());
  const ids = Array.from({ length: 5 }, () => randomUUID());
  for (const [index, user] of users.entries()) {
    await db.execute(
      sql`INSERT INTO accounts(id,type,user_id,handle,display_name) VALUES (${ids[index]},'personal',${user},${'a' + randomUUID().replaceAll('-', '').slice(0, 20)},'Bạn')`,
    );
    if (index !== 1)
      await db.execute(
        sql`INSERT INTO follows(follower_user_id,account_id,status,approved_at) VALUES (${viewer},${ids[index]},${index === 2 ? 'pending' : 'active'},${index === 2 ? null : new Date()})`,
      );
  }
  const pair = [viewer, users[1]!].sort();
  await db.execute(
    sql`INSERT INTO friendships(user_low,user_high) VALUES (${pair[0]},${pair[1]})`,
  );
  await db.execute(
    sql`INSERT INTO mutes(muter_user_id,account_id) VALUES (${viewer},${ids[3]})`,
  );
  await db.execute(
    sql`UPDATE accounts SET status='deactivated' WHERE id=${ids[4]}`,
  );
  const audience = new PgAudience(db, () => 10);
  expect(
    (await audience.loadDetails(viewer)).followingAccountIds.sort(),
  ).toEqual(ids.slice(0, 2).sort());
  await db.execute(
    sql`INSERT INTO blocks(blocker_user_id,blocked_user_id) VALUES (${users[0]},${viewer})`,
  );
  expect((await audience.loadDetails(viewer)).followingAccountIds).toEqual([
    ids[1],
  ]);
  await expect(
    new PgAudience(db, () => 0).loadDetails(viewer),
  ).rejects.toThrow();
});
