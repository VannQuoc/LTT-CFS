import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import {
  activityEvent,
  communityActivitySubjects as community,
  contentActivitySubjects as content,
  contentNotificationRoute,
  notificationActivityHeader,
  notificationRoutes,
  moderationActivitySubject,
  commentItem,
  postItem,
  communityRoutes,
} from '../packages/contracts/dist/index.js';
import { openPostgres, sql } from '../packages/db-kit/dist/index.js';
import {
  createLogger,
  createServiceApp,
  createServiceTokenSigner,
  createServiceTokenVerifier,
  decodeOutboxEvent,
  SettingsClient,
} from '../packages/service-kit/dist/index.js';
import { portOf, startPostgres } from '../packages/testing/dist/index.js';
import { registerMentionLookup } from '../services/community/dist/modules/relations/http/mention-lookup.js';
import { PgGroupSession } from '../services/community/dist/modules/groups/infrastructure/pg-groups.js';
import { registerNotificationRecipientRoute } from '../services/community/dist/modules/relations/http/notification-recipient.js';
import { PgRelations } from '../services/community/dist/modules/relations/infrastructure/pg-relations.js';
import { PgComments } from '../services/content/dist/modules/comments/infrastructure/pg-comments.js';
import { PgEvidence } from '../services/content/dist/modules/moderation/infrastructure/pg-evidence.js';
import { registerContentNotificationRoute } from '../services/content/dist/modules/notifications/http/recipient.js';
import { publicComment } from '../services/content/dist/modules/comments/application/comments.js';
import { eraseUser } from '../services/content/dist/modules/erasure/infrastructure/pg-erasure.js';
import {
  createMentionLookup,
  Mentions,
  mentionTokens,
} from '../services/content/dist/modules/mentions/infrastructure/mentions.js';
import { publicPost } from '../services/content/dist/modules/posts/application/posts.js';
import { PgPosts } from '../services/content/dist/modules/posts/infrastructure/pg-posts.js';
import { PgReactions } from '../services/content/dist/modules/reactions/infrastructure/pg-reactions.js';
import { registerModerationRoutes } from '../services/moderation/dist/modules/cases/http/routes.js';
import { PgCases } from '../services/moderation/dist/modules/cases/infrastructure/pg-cases.js';
import { PgReports } from '../services/moderation/dist/modules/cases/infrastructure/pg-reports.js';
import { registerNotificationRoutes } from '../services/notification/dist/http/routes.js';
import { consumeActivity } from '../services/notification/dist/infrastructure/activity.js';
import { PgActivity } from '../services/notification/dist/infrastructure/pg-activity.js';
import { PgNotifications } from '../services/notification/dist/infrastructure/pg-notifications.js';
import { PgPush } from '../services/notification/dist/infrastructure/pg-push.js';
import { createUpstream } from '../services/notification/dist/infrastructure/upstream.js';

function postgres(connectionString) {
  return openPostgres({
    connectionString,
    maxConnections: 3,
    maxWaiting: 8,
    timeoutMs: 5000,
    idleTimeoutMs: 5000,
  });
}

async function databases(cleanup) {
  let address = process.env.LTT_TEST_POSTGRES_URL;
  if (!address) {
    const pg = await startPostgres();
    cleanup.defer(() => pg.stop());
    address = 'postgres://ltt:test-only@' + portOf(pg, 5432) + '/ltt';
  }
  const admin = postgres(address);
  cleanup.defer(() => admin.close());
  const result = {};
  for (const service of [
    'content',
    'community',
    'moderation',
    'notification',
  ]) {
    const database = 't15b_' + randomUUID().replaceAll('-', '');
    await admin.execute(sql.raw('CREATE DATABASE ' + database));
    const url = new URL(address);
    url.pathname = '/' + database;
    const session = postgres(url.href);
    cleanup.defer(() => session.close());
    const dir = new URL(
      '../services/' + service + '/src/db/migrations/',
      import.meta.url,
    );
    for (const name of (await readdir(dir))
      .filter((name) => name.endsWith('.sql'))
      .sort()) {
      await session.execute(
        sql.raw(await readFile(new URL(name, dir), 'utf8')),
      );
    }
    result[service] = session;
  }
  return result;
}

async function serve(cleanup, routes) {
  const app = await createServiceApp(
    {
      routes,
      initialize: async () => {},
      isReady: async () => true,
      stop: async () => {},
      close: async () => {},
    },
    createLogger('silent'),
  );
  cleanup.defer(() => app.close());
  const origin = await app.server.listen({ host: '127.0.0.1', port: 0 });
  return { origin, inject: (input) => app.server.inject(input) };
}

function signingKeys() {
  const publicKeys = new Map();
  const privateKeys = new Map();
  for (const service of ['content', 'notification', 'gateway']) {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
    const id =
      service +
      '-' +
      createHash('sha256').update(raw).digest('hex').slice(0, 24);
    publicKeys.set(id, publicKey);
    privateKeys.set(
      service,
      privateKey.export({ format: 'pem', type: 'pkcs8' }),
    );
  }
  return {
    privateKey: (service) => privateKeys.get(service),
    verify: (service) =>
      createServiceTokenVerifier(service, async (id) => publicKeys.get(id)),
    sign: (service) =>
      createServiceTokenSigner(service, privateKeys.get(service)),
  };
}

async function events(db, subjects) {
  const rows = await db.execute(sql`
    SELECT subject, envelope, trace FROM outbox
    WHERE subject = ANY(${sql.param(subjects)}::text[]) ORDER BY id
  `);
  return rows.map(({ subject, envelope, trace }) =>
    decodeOutboxEvent(subject, envelope, trace),
  );
}

const activity = (subject, rows) =>
  rows.filter((event) => event.subject === subject);

test(
  'T15b: producer, outbox và consumer qua các tuyến SERVICE',
  { timeout: 180_000 },
  async (t) => {
    await using cleanup = new AsyncDisposableStack();
    const db = await databases(cleanup);
    const keys = signingKeys();
    const settings = new SettingsClient(
      { connect: async () => [] },
      { reader: 'notification', appEnv: 'dev' },
    );
    const actors = {};
    for (const name of [
      'owner',
      'author',
      'second',
      'blocked',
      'muted',
      'erased',
      'reviewer',
      'applicant',
      'rejected',
    ]) {
      const userId = randomUUID();
      const [account] = await db.community.execute(sql`
      INSERT INTO accounts (type, user_id, handle, display_name)
      VALUES ('personal', ${userId}, ${name}, ${name}) RETURNING id
    `);
      actors[name] = { userId, accountId: account.id };
    }

    const communityApp = await serve(cleanup, (server) => {
      registerNotificationRecipientRoute(
        server,
        db.community,
        keys.verify('community'),
      );
      registerMentionLookup(server, db.community, keys.verify('community'));
    });
    const contentApp = await serve(cleanup, (server) =>
      registerContentNotificationRoute(
        server,
        db.content,
        keys.verify('content'),
        {
          SERVICE_SIGNING_KEY: keys.privateKey('content'),
          COMMUNITY_ORIGIN: communityApp.origin,
          STARTUP_TIMEOUT_MS: 5000,
        },
      ),
    );
    const moderationApp = await serve(cleanup, (server) =>
      registerModerationRoutes(
        server,
        db.moderation,
        new PgReports(db.moderation),
        settings,
        {
          verifyService: keys.verify('moderation'),
          authenticate: async () => {
            throw new Error('Thiếu access token.');
          },
        },
      ),
    );
    const upstream = createUpstream({
      SERVICE_SIGNING_KEY: keys.privateKey('notification'),
      COMMUNITY_ORIGIN: communityApp.origin,
      CONTENT_ORIGIN: contentApp.origin,
      MODERATION_ORIGIN: moderationApp.origin,
      STARTUP_TIMEOUT_MS: 5000,
    });
    const store = new PgNotifications(db.notification);
    const notificationApp = await serve(cleanup, (server) =>
      registerNotificationRoutes(
        server,
        store,
        settings,
        new PgPush(db.notification),
        undefined,
        keys.verify('notification'),
        async (token) => ({
          userId: token,
        }),
      ),
    );
    const consume = consumeActivity(
      new PgActivity(db.notification),
      upstream,
      () => 30,
    );
    const deliver = (event) => consume(event.envelope, 'evt.' + event.subject);
    const list = async (userId, capable = true) => {
      const response = await notificationApp.inject({
        url: notificationRoutes.list.path,
        headers: {
          authorization: 'Bearer ' + userId,
          'x-service-token': keys.sign('gateway')('notification'),
          ...(capable && { [notificationActivityHeader]: '1' }),
        },
      });
      assert.equal(response.statusCode, 200, response.body);
      return response.json().items;
    };
    const {
      owner,
      author,
      second,
      blocked,
      muted,
      erased,
      reviewer,
      applicant,
      rejected,
    } = actors;
    const posts = new PgPosts(db.content, () => 60);
    const comments = new PgComments(db.content, () => 60);
    const reactions = new PgReactions(db.content);
    const evidence = new PgEvidence(db.content);

    await t.test(
      'bình luận, trả lời và cảm xúc ẩn danh, tách tác giả và gộp khi phát lại',
      async () => {
        const post = await posts.create(
          owner.userId,
          { body: 'Bài ẩn danh', anonymous: true },
          null,
        );
        const [stored] = await db.content.execute(
          sql`SELECT public_id FROM posts WHERE id = ${post.id}`,
        );
        const first = await comments.create(author.userId, post.id, {
          body: 'Bình luận',
          anonymous: true,
        });
        const secondComment = await comments.create(second.userId, post.id, {
          body: 'Bình luận khác',
          anonymous: true,
        });
        const own = await comments.create(owner.userId, post.id, {
          body: 'Bình luận của tôi',
          anonymous: true,
        });
        const reply = await comments.create(second.userId, post.id, {
          body: 'Trả lời',
          parentId: first.id,
          anonymous: true,
        });
        await comments.create(author.userId, post.id, {
          body: 'Tự trả lời',
          parentId: first.id,
          anonymous: true,
        });
        await reactions.change(second.userId, 'comment', first.id, 'like', [
          'like',
          'love',
        ]);
        await reactions.change(second.userId, 'comment', first.id, 'love', [
          'like',
          'love',
        ]);
        await reactions.change(owner.userId, 'post', post.id, 'like', ['like']);
        const rows = await events(db.content, [
          content.comment,
          content.reply,
          content.reaction,
        ]);
        assert.deepEqual(
          activity(content.comment, rows).map(
            ({ envelope }) => envelope.payload.id,
          ),
          [first.id, secondComment.id, own.id],
        );
        assert.equal(activity(content.reply, rows).length, 2);
        assert.equal(activity(content.reaction, rows).length, 2);
        assert.equal(
          rows.find(({ envelope }) => envelope.payload.id === reply.id).envelope
            .occurred_at,
          reply.createdAt,
        );
        for (const { envelope } of rows) {
          assert.deepEqual(Object.keys(envelope.payload), ['id']);
          for (const id of [
            owner.userId,
            author.userId,
            second.userId,
            post.id,
          ])
            assert.ok(!JSON.stringify(envelope).includes(id));
        }
        assert.equal(
          (
            await contentApp.inject({
              url:
                contentNotificationRoute.path + '?kind=comment&id=' + first.id,
              headers: { 'x-service-token': keys.sign('gateway')('content') },
            })
          ).statusCode,
          401,
        );
        for (const event of rows) {
          await deliver(event);
          await deliver(event);
        }
        assert.deepEqual(
          (await list(owner.userId)).map(({ type, objectId, count }) => ({
            type,
            objectId,
            count,
          })),
          [{ type: 'comment', objectId: stored.public_id, count: 2 }],
        );
        const authorRows = await list(author.userId);
        assert.deepEqual(
          new Set(authorRows.map(({ type }) => type)),
          new Set(['reply', 'reaction']),
        );
        assert.ok(
          authorRows.every(
            ({ objectId, count }) => objectId === first.id && count === 1,
          ),
        );
        assert.deepEqual(await list(second.userId), []);
        assert.deepEqual(await list(owner.userId, false), []);
        assert.ok(!JSON.stringify(authorRows).includes(second.userId));
        const all = await db.notification.execute(
          sql`SELECT * FROM activity_notifications`,
        );
        assert.ok(!JSON.stringify(all).includes(second.userId));
        assert.equal(await posts.remove(owner.userId, post.id), true);
        const [deleted] = await events(db.content, [content.post_deleted]);
        assert.deepEqual(deleted.envelope.payload, { id: stored.public_id });
        await deliver(deleted);
        await deliver(deleted);
        assert.deepEqual(await list(owner.userId), []);
        assert.deepEqual(await list(author.userId), []);
      },
    );

    await t.test(
      'lọc chặn hai chiều, tắt tiếng và dấu xoá khi nhận sự kiện muộn',
      async () => {
        await db.community.execute(sql`
      INSERT INTO blocks (blocker_user_id, blocked_user_id)
      VALUES (${blocked.userId}, ${author.userId}), (${author.userId}, ${second.userId})
    `);
        await db.community.execute(sql`
      INSERT INTO mutes (muter_user_id, account_id) VALUES (${muted.userId}, ${author.accountId})
    `);
        await db.notification.execute(
          sql`INSERT INTO erased_recipients VALUES (${erased.userId})`,
        );
        for (const recipient of [blocked, second, muted, erased]) {
          const post = await posts.create(
            recipient.userId,
            { body: 'Bài công khai', anonymous: false },
            'Tác giả',
          );
          const comment = await comments.create(author.userId, post.id, {
            body: 'Bình luận bị lọc',
            anonymous: false,
            displayName: 'Tên công khai',
          });
          const outbox = await events(db.content, [content.comment]);
          const event = outbox.find(
            ({ envelope }) => envelope.payload.id === comment.id,
          );
          await deliver(event);
          await deliver(event);
          assert.deepEqual(await list(recipient.userId), []);
        }
        await db.community.execute(sql`DELETE FROM blocks`);
      },
    );

    await t.test(
      'gỡ bài ẩn danh và xét kháng nghị qua đúng người nhận',
      async () => {
        const post = await posts.create(
          owner.userId,
          { body: 'Bài bị gỡ', anonymous: true },
          null,
        );
        const [stored] = await db.content.execute(
          sql`SELECT public_id FROM posts WHERE id = ${post.id}`,
        );
        const caseId = randomUUID();
        await evidence.hold({
          caseId,
          reporterId: author.userId,
          targetType: 'post',
          targetId: stored.public_id,
          version: 1,
        });
        const operation = { caseId, operationId: randomUUID(), mode: 'remove' };
        assert.deepEqual(await evidence.visibility(operation), {
          applied: true,
        });
        assert.deepEqual(await evidence.visibility(operation), {
          applied: true,
        });
        const removals = await events(db.content, [content.post_removed]);
        assert.equal(removals.length, 1);
        assert.deepEqual(removals[0].envelope.payload, {
          id: stored.public_id,
        });
        await deliver(removals[0]);
        await deliver(removals[0]);
        await db.moderation.execute(sql`
      INSERT INTO cases (id, target_type, target_id, target_version, tier, status, outcome, closed_at, decided_by)
      VALUES (${caseId}, 'post', ${stored.public_id}, 1, 'platform', 'closed', 'violation', now(), ${author.userId})
    `);
        const [appeal] = await db.moderation.execute(sql`
      INSERT INTO appeals (case_id, user_id, body)
      VALUES (${caseId}, ${owner.userId}, 'Kháng nghị') RETURNING id
    `);
        const cases = new PgCases(db.moderation, {
          claim: 10,
          page: 20,
          urgent: 1,
          high: 10,
          normal: 30,
          appeal: 14,
        });
        const judge = { userId: reviewer.userId, allowed: async () => true };
        await cases.claim(judge, caseId);
        await cases.review(
          judge,
          caseId,
          { result: 'uphold', rule: 'spam', reason: 'Giữ quyết định' },
          {},
        );
        const [decision] = await events(db.moderation, [
          moderationActivitySubject,
        ]);
        assert.deepEqual(decision.envelope.payload, { id: appeal.id });
        assert.ok(!JSON.stringify(decision.envelope).includes(owner.userId));
        await deliver(decision);
        await deliver(decision);
        const rows = await list(owner.userId);
        assert.deepEqual(
          rows.map(({ type, objectId, count, outcome }) => ({
            type,
            objectId,
            count,
            outcome,
          })),
          [
            {
              type: 'appeal_decision',
              objectId: caseId,
              count: 1,
              outcome: 'uphold',
            },
            {
              type: 'post_removed',
              objectId: stored.public_id,
              count: 1,
              outcome: null,
            },
          ],
        );
        assert.ok(!JSON.stringify(rows).includes(reviewer.userId));
        assert.deepEqual(await list(reviewer.userId), []);
      },
    );

    await t.test(
      'theo dõi, gửi và nhận bạn bè, duyệt và từ chối tham gia',
      async () => {
        const relations = new PgRelations(db.community);
        await relations.transaction(async (tx) => {
          await tx.addFollow(author.userId, applicant.accountId, 'active');
          await tx.addFriendRequest(author.userId, applicant.userId);
          await tx.deleteFriendRelations(applicant.userId, author.userId);
          await tx.addFriendship(applicant.userId, author.userId);
        });
        const [group] = await db.community.execute(sql`
      INSERT INTO groups (type, name) VALUES ('school', 'Nhóm thử') RETURNING id
    `);
        await db.community.transaction(async (tx) => {
          const groups = new PgGroupSession(db.community, tx);
          for (const [account, outcome] of [
            [applicant, 'approved'],
            [rejected, 'rejected'],
          ]) {
            await groups.addRequest(group.id, account.userId);
            const [request] = await tx.execute(sql`
              SELECT id FROM join_requests WHERE group_id = ${group.id} AND user_id = ${account.userId}
            `);
            await groups.decideRequest(request.id, outcome, reviewer.userId);
            await groups.decideRequest(request.id, outcome, reviewer.userId);
          }
        });
        const rows = await events(db.community, Object.values(community));
        assert.deepEqual(
          rows.map(({ subject }) => subject),
          [
            community.follow,
            community.friend_request,
            community.friend_accept,
            community.join_approved,
            community.join_rejected,
          ],
        );
        for (const event of rows) {
          assert.deepEqual(Object.keys(event.envelope.payload).sort(), [
            'actorId',
            'id',
            'recipientId',
          ]);
          await deliver(event);
          await deliver(event);
        }
        await consume(
          activityEvent(randomUUID(), community.follow, {
            id: applicant.accountId,
            recipientId: applicant.userId,
            actorId: applicant.userId,
          }).envelope,
          'evt.' + community.follow,
        );
        const forApplicant = await list(applicant.userId);
        assert.deepEqual(
          forApplicant.map(({ type, objectId, count }) => ({
            type,
            objectId,
            count,
          })),
          [
            { type: 'join_approved', objectId: group.id, count: 1 },
            { type: 'friend_request', objectId: author.userId, count: 1 },
            { type: 'follow', objectId: applicant.accountId, count: 1 },
          ],
        );
        assert.deepEqual(
          (await list(author.userId)).map(({ type }) => type),
          ['friend_accept'],
        );
        assert.deepEqual(
          (await list(rejected.userId)).map(({ type }) => type),
          ['join_rejected'],
        );
        assert.deepEqual(await store.unread(applicant.userId, true), {
          count: 3,
        });
        assert.deepEqual(
          await store.read(rejected.userId, forApplicant[0].id, true),
          { count: 0 },
        );
        assert.deepEqual(await store.read(applicant.userId, undefined, true), {
          count: 3,
        });
        await db.notification.execute(
          sql`INSERT INTO erased_recipients VALUES (${applicant.userId})`,
        );
        assert.deepEqual(await list(applicant.userId), []);
      },
    );

    await t.test(
      'T15c: nhắc tên theo ID, lọc quyền và phát lại an toàn',
      async () => {
        const users = {};
        for (const handle of [
          'mentionactor',
          'mentiontarget',
          'mentionextra',
          'mentionblocked',
          'mentionerased',
        ]) {
          const userId = randomUUID();
          const [account] = await db.community.execute(sql`
          INSERT INTO accounts (type, user_id, handle, display_name)
          VALUES ('personal', ${userId}, ${handle}, ${handle}) RETURNING id
        `);
          users[handle] = { userId, accountId: account.id };
        }
        const actor = users.mentionactor;
        const target = users.mentiontarget;
        const extra = users.mentionextra;
        const blocked = users.mentionblocked;
        const erased = users.mentionerased;
        const blockMention = (from, to) =>
          db.community.execute(sql`
          INSERT INTO blocks (blocker_user_id, blocked_user_id) VALUES (${from.userId}, ${to.userId})
        `);
        await blockMention(blocked, actor);
        await db.community.execute(
          sql`UPDATE accounts SET status = 'deactivated' WHERE id = ${erased.accountId}`,
        );
        const lookup = createMentionLookup({
          SERVICE_SIGNING_KEY: keys.privateKey('content'),
          COMMUNITY_ORIGIN: communityApp.origin,
          STARTUP_TIMEOUT_MS: 5000,
        });
        const mentions = new Mentions(lookup, () => 2);
        const postStore = new PgPosts(
          db.content,
          () => 60,
          undefined,
          mentions,
        );
        const commentStore = new PgComments(db.content, () => 60, mentions);
        const notices = () => events(db.content, [content.mention]);
        const invalidCaller = await communityApp.inject({
          method: 'POST',
          url: communityRoutes.mentionLookup.path,
          headers: { 'x-service-token': keys.sign('gateway')('community') },
          payload: {
            entries: [
              {
                key: 0,
                actorId: actor.userId,
                target: { handle: 'mentiontarget' },
              },
            ],
          },
        });
        assert.equal(invalidCaller.statusCode, 401);
        assert.deepEqual(
          mentionTokens(
            'mail@abc.com @EVERYONE (@Good_Name). @no..way @other @last',
            2,
          ),
          ['good_name', 'other'],
        );

        const post = await postStore.create(
          actor.userId,
          {
            anonymous: true,
            body: '@mentiontarget @MentionTarget @mentionextra @mentionblocked',
          },
          null,
        );
        assert.deepEqual(
          postItem
            .parse(publicPost(post))
            .mentions?.map((m) => m.id)
            .sort(),
          [target.accountId, extra.accountId].sort(),
        );
        assert.ok(!JSON.stringify(publicPost(post)).includes(actor.userId));
        assert.equal(publicPost(post).author, null);

        const plain = await postStore.create(
          actor.userId,
          {
            anonymous: false,
            body: '@mentionblocked @mentionerased',
          },
          'Tác giả',
        );
        assert.equal(publicPost(plain).mentions, undefined);
        const self = await postStore.create(
          actor.userId,
          {
            anonymous: true,
            body: '@mentionactor',
          },
          null,
        );
        assert.equal(publicPost(self).mentions, undefined);

        await db.community.execute(
          sql`UPDATE accounts SET handle = 'mentionrenamed' WHERE id = ${target.accountId}`,
        );
        const feed = await postStore.list(target.userId, undefined, 10);
        const hydrated = feed.find((entry) => entry.post.id === post.id)?.post;
        assert.deepEqual(
          hydrated?.mentions?.find((m) => m.id === target.accountId),
          {
            id: target.accountId,
            handle: 'mentionrenamed',
            displayName: 'mentiontarget',
            tokens: ['mentiontarget'],
          },
        );
        assert.equal(
          await postStore.edit(extra.userId, post.id, 'Không được phép'),
          false,
        );
        assert.equal(
          await postStore.edit(
            actor.userId,
            post.id,
            'Sửa @mentiontarget @mentionrenamed',
          ),
          true,
        );
        const firstEvents = await notices();
        assert.equal(firstEvents.length, 2);
        for (const event of firstEvents) {
          assert.deepEqual(Object.keys(event.envelope.payload), ['id']);
          assert.ok(!JSON.stringify(event.envelope).includes(actor.userId));
          await deliver(event);
          await deliver(event);
        }
        const targetNotices = await list(target.userId);
        assert.equal(targetNotices.length, 1);
        assert.equal(targetNotices[0].type, 'mention');
        assert.equal(targetNotices[0].objectId, post.id);
        assert.equal(targetNotices[0].count, 1);
        assert.ok(!JSON.stringify(targetNotices).includes(actor.userId));
        assert.deepEqual(await list(extra.userId), []);

        const comment = await commentStore.create(actor.userId, post.id, {
          anonymous: true,
          body: '@mentiontarget @mentionextra',
        });
        const response = commentItem.parse(publicComment(comment));
        assert.equal(response.author, null);
        assert.deepEqual(
          response.mentions?.map((m) => m.id),
          [extra.accountId],
        );
        assert.ok(!JSON.stringify(response).includes(actor.userId));
        assert.equal(
          await commentStore.edit(
            actor.userId,
            comment.id,
            '@mentionextra @mentionrenamed',
          ),
          true,
        );
        assert.equal(
          await commentStore.edit(
            actor.userId,
            comment.id,
            'Sửa @mentionextra @mentionrenamed',
          ),
          true,
        );
        const fresh = (await notices()).filter(
          (event) =>
            !firstEvents.some(
              (previous) =>
                previous.envelope.event_id === event.envelope.event_id,
            ),
        );
        assert.equal(fresh.length, 2);

        await blockMention(extra, actor);
        await db.community.execute(
          sql`DELETE FROM accounts WHERE id = ${target.accountId}`,
        );
        const eraseEvent = randomUUID();
        await eraseUser(db.content, target.userId, eraseEvent);
        await eraseUser(db.content, target.userId, eraseEvent);
        const [remaining] = await db.content.execute(sql`
        SELECT count(*)::int AS total FROM content_mentions WHERE user_id = ${target.userId}
      `);
        assert.equal(remaining.total, 0);
        for (const event of fresh) await deliver(event);
        assert.deepEqual(await list(extra.userId), []);
        assert.equal((await list(target.userId)).length, 1);
        const thread = await commentStore.list(
          actor.userId,
          'comments',
          post.id,
          undefined,
          10,
        );
        assert.equal(thread.rows[0].comment.mentions, undefined);
      },
    );
  },
);
