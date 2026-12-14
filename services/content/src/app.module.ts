import { exportCompletedSubject, postOptionsRoute } from '@ltt/contracts';
import { runExportParticipant } from '@ltt/service-kit';
import { exportProjection } from './export-projection.js';
import {
  contentActivitySubjects,
  contentItemExpired,
  mediaPostPublished,
  erasureCompletionSubjects,
  moderationCaseClosed,
  communityAudienceChanged,
} from '@ltt/contracts';
import { runOutbox, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import {
  createAccessTokenVerifier,
  createEventPublisher,
  createNatsConnector,
  createServiceTokenVerifier,
  decodeOutboxEvent,
  NatsSettingsTransport,
  openNatsServiceTokenKeys,
  runDurableConsumer,
  SettingsClient,
} from '@ltt/service-kit';
import type { createLogger, ServiceDefinition } from '@ltt/service-kit';
import { setTimeout as delay } from 'node:timers/promises';
import { registerContentNotificationRoute } from './modules/notifications/http/recipient.js';
import { registerEvidenceRoutes } from './modules/moderation/http/routes.js';
import {
  evidenceConsumer,
  PgEvidence,
} from './modules/moderation/infrastructure/pg-evidence.js';
import { contentOutboxDefaults } from './env.js';
import type { env } from './env.js';
import { registerCommentRoutes } from './modules/comments/http/routes.js';
import { PgComments } from './modules/comments/infrastructure/pg-comments.js';
import { createCursorCodec } from './modules/posts/http/cursor.js';
import { registerPostRoutes } from './modules/posts/http/routes.js';
import { registerPostDiscovery } from './modules/posts/http/discovery-routes.js';
import { registerGuestPostPreview } from './modules/posts/http/guest-preview.js';
import { contentRoute } from './internal-route.js';
import { createMediaClient } from './modules/posts/infrastructure/media.js';
import {
  createStoryMessagingClient,
  createStoryDetailsClient,
  registerStoryRoutes,
} from './modules/stories/routes.js';
import { Stories } from './modules/stories/store.js';
import { createManagerLookup } from './modules/posts/infrastructure/community.js';
import { PgPosts } from './modules/posts/infrastructure/pg-posts.js';
import {
  createPostAudienceClient,
  projectAudience,
} from './modules/posts/infrastructure/audience.js';
import {
  createMentionLookup,
  Mentions,
} from './modules/mentions/infrastructure/mentions.js';
import { registerReactionRoutes } from './modules/reactions/http/routes.js';
import { PgReactions } from './modules/reactions/infrastructure/pg-reactions.js';

import { erasureConsumer } from './modules/erasure/application/erasure.js';
import { receiveErasure } from './modules/erasure/infrastructure/nats-erasure.js';
import { eraseUser } from './modules/erasure/infrastructure/pg-erasure.js';

export const serviceName = 'content';

export function createContentService(
  options: ReturnType<typeof env.read>,
  database: ServiceDatabase,
  logger: ReturnType<typeof createLogger>,
): ServiceDefinition {
  const open = createNatsConnector(options);
  const settings = new SettingsClient(
    new NatsSettingsTransport(() => open(false), options.STARTUP_TIMEOUT_MS),
    {
      reader: serviceName,
      appEnv: options.APP_ENV,
      warn: (event) => logger.log('warn', event),
    },
  );
  let exportWorker: Promise<void> | undefined;
  const controller = new AbortController();
  const failed = () => logger.log('error', 'service.backgroundFailed');
  let outbox: Promise<void> | undefined;
  let workerStopped = false;
  let consumer: Promise<void> | undefined;
  let audienceConsumer: Promise<void> | undefined;
  let releases: Promise<void> | undefined;
  let purge: Promise<void> | undefined;
  const timeoutMs = () => settings.get('ops.serviceHttp.timeoutMs');
  const media = options.SERVICE_SIGNING_KEY
    ? createMediaClient(
        options.MEDIA_ORIGIN ?? 'http://media:3000',
        options.SERVICE_SIGNING_KEY,
        timeoutMs,
      )
    : undefined;
  const audience = createPostAudienceClient(options, timeoutMs);
  const schoolOf = async (actor: string) => {
    const schools = (await audience.lookup(actor)).keys.filter((key) =>
      key.startsWith('school:'),
    );
    return schools.length === 1
      ? schools[0]!.slice('school:'.length)
      : undefined;
  };
  const evidence = new PgEvidence(database, media, audience.lookup, () =>
    settings.get('content.cleanup.expiryGraceHours'),
  );
  let connection: Awaited<ReturnType<typeof open>> | undefined;
  let keyFor: Awaited<ReturnType<typeof openNatsServiceTokenKeys>> | undefined;
  const findKey = async (kid: string) => {
    if (!keyFor) throw new Error('Nguồn JWKS chưa sẵn sàng.');
    return keyFor(kid);
  };
  return {
    routes(server) {
      const cursors = createCursorCodec(options.CONTENT_CURSOR_KEY);
      const verifyService = createServiceTokenVerifier(serviceName, findKey);
      const verifyAccess = createAccessTokenVerifier({
        keyFor: findKey,
        issuer: 'identity',
        audience: 'ltt',
      });
      contentRoute(server, { verifyService, verifyAccess })(
        postOptionsRoute,
        async (actor, _request, reply) => {
          const school = await schoolOf(actor);
          void reply.header(
            'cache-control',
            `private, max-age=${settings.get('content.post.optionsCacheSeconds')}`,
          );
          return {
            expiryHours: settings.get(
              'content.post.expiryHours',
              school ? { school } : {},
            ),
            maxLength: settings.get('content.post.maxLength'),
            maxImages: settings.get('content.post.maxImages'),
          };
        },
      );
      if (media)
        registerStoryRoutes(
          contentRoute(server, { verifyService, verifyAccess }),
          new Stories(database, audience.lookup, media, () => ({
            hours: settings.get('retention.storyHours'),
            page: settings.get('content.story.pageSize'),
            maximum: settings.get('content.story.maxPerAuthor'),
            friends: settings.get('content.story.closeFriendsLimit'),
            text: settings.get('content.story.overlayLength'),
          })),
          () => settings.get('release.stories'),
          createStoryMessagingClient(
            options.MESSAGING_ORIGIN ?? 'http://messaging:3000',
            options.SERVICE_SIGNING_KEY,
            timeoutMs,
          ),
          createStoryDetailsClient(
            options.COMMUNITY_ORIGIN ?? 'http://community:3000',
            options.MEDIA_ORIGIN ?? 'http://media:3000',
            options.SERVICE_SIGNING_KEY,
            timeoutMs,
          ),
        );
      registerContentNotificationRoute(
        server,
        database,
        verifyService,
        options,
        timeoutMs,
        audience.lookup,
      );
      registerEvidenceRoutes(
        server,
        evidence,
        () => settings.get('content.moderation.contextComments'),
        verifyService,
      );
      const roundingMinutes = () =>
        settings.get('content.confession.roundingMinutes');
      const mentions = new Mentions(
        createMentionLookup(options, timeoutMs),
        () => settings.get('content.mention.maxPerItem'),
      );
      const posts = new PgPosts(
        database,
        roundingMinutes,
        media,
        mentions,
        audience.lookup,
        () => settings.get('content.hashtag.maxPerPost'),
        async (choice, actor, scopedSchool) => {
          const school = scopedSchool ?? (await schoolOf(actor));
          return settings.get(
            'content.post.expiryHours',
            school ? { school } : {},
          )[choice];
        },
      );
      registerPostDiscovery(
        contentRoute(server, { verifyService, verifyAccess }),
        posts,
        cursors,
        () => ({
          pageSize: settings.get('feed.pageSize'),
          maxPageSize: settings.get('feed.maxPageSize'),
          trendingHours: settings.get('content.hashtag.trendingWindowHours'),
          trendingLimit: settings.get('content.hashtag.trendingLimit'),
          searchLimit: settings.get('content.search.maxResults'),
        }),
        audience.profileTarget,
      );
      registerGuestPostPreview(
        server,
        verifyService,
        posts,
        (school) => settings.get('confession.publicWeb', { school }),
        audience.profileTarget,
        () => settings.get('web.guest.freeViews'),
      );
      registerPostRoutes(server, {
        cursors,
        store: posts,
        placementLookup: audience.placement,
        managerLookup: createManagerLookup(options, timeoutMs),
        confessionsEnabled: () => settings.get('content.confession.enabled'),
        verifyService,
        verifyAccess,
        limits: () => ({
          maxBody: settings.get('content.post.maxLength'),
          pageSize: settings.get('feed.pageSize'),
          maxPageSize: settings.get('feed.maxPageSize'),
        }),
      });
      registerCommentRoutes(server, {
        cursors,
        store: new PgComments(
          database,
          roundingMinutes,
          mentions,
          audience.lookup,
        ),
        verifyService,
        verifyAccess,
        limits: () => ({
          maxBody: settings.get('content.comment.maxLength'),
          pageSize: settings.get('content.comment.pageSize'),
          maxPageSize: settings.get('content.comment.maxPageSize'),
        }),
      });
      registerReactionRoutes(server, {
        store: new PgReactions(database, audience.lookup),
        verifyService,
        verifyAccess,
        limits: () => ({
          kinds: settings.get('content.reaction.kinds'),
          maxBatch: settings.get('content.reaction.maxBatch'),
        }),
      });
    },
    async initialize() {
      await database.execute(sql`
        SELECT 1 FROM posts, outbox, content_mentions, erased_mention_recipients, viewer_audiences LIMIT 0
      `);
      connection = await open(true);
      keyFor = await openNatsServiceTokenKeys(connection);
      await settings.start();
      if (options.EXPORT_STORE) {
        exportWorker = runExportParticipant(
          connection,
          {
            signal: controller.signal,
            timeout: options.STARTUP_TIMEOUT_MS,
            maxDeliver: Infinity,
            retryMs: options.CONSUMER_RETRY_MS,
            failed,
          },
          options.EXPORT_STORE,
          database,
          'content',
          exportProjection,
        ).catch(() => {
          workerStopped = true;
          failed();
        });
      }
      consumer = runDurableConsumer(connection, {
        signal: controller.signal,
        name: erasureConsumer,
        timeout: options.STARTUP_TIMEOUT_MS,
        maxDeliver: options.CONSUMER_MAX_DELIVER,
        retryMs: options.CONSUMER_RETRY_MS,
        failed,
        handle: (event) =>
          receiveErasure(
            (userId, eventId) => eraseUser(database, userId, eventId),
            event,
          ),
      });
      audienceConsumer = runDurableConsumer(connection, {
        signal: controller.signal,
        name: 'content-audience',
        timeout: options.STARTUP_TIMEOUT_MS,
        maxDeliver: options.CONSUMER_MAX_DELIVER,
        retryMs: options.CONSUMER_RETRY_MS,
        failed,
        handle: async (event, subject) => {
          if (subject === `evt.${communityAudienceChanged}`)
            await projectAudience(database, audience.lookup, event);
        },
      }).catch(() => {
        workerStopped = true;
        failed();
      });
      if (options.CONTENT_MODERATION_RELEASE_ENABLED) {
        releases = runDurableConsumer(connection, {
          signal: controller.signal,
          name: evidenceConsumer,
          timeout: options.STARTUP_TIMEOUT_MS,
          maxDeliver: options.CONSUMER_MAX_DELIVER,
          retryMs: options.CONSUMER_RETRY_MS,
          failed,
          handle: async (event, subject) => {
            if (subject === `evt.${moderationCaseClosed}`)
              await evidence.release(
                event,
                settings.get('retention.moderatedContentDays'),
              );
          },
        }).catch(() => {
          workerStopped = true;
          failed();
        });
      }
      purge = (async () => {
        while (!controller.signal.aborted) {
          await evidence
            .purge({
              batch: settings.get('content.cleanup.batchSize'),
              expiryHours: settings.get('content.cleanup.expiryGraceHours'),
              withdrawnDays: settings.get('retention.withdrawnContentDays'),
              removedDays: settings.get('retention.moderatedContentDays'),
            })
            .catch(failed);
          await delay(
            settings.get('content.cleanup.intervalSeconds') * 1000,
            undefined,
            {
              signal: controller.signal,
            },
          ).catch(() => {
            if (!controller.signal.aborted) failed();
          });
        }
      })().catch(() => {
        workerStopped = true;
        failed();
      });
      const send = createEventPublisher(connection, options.STARTUP_TIMEOUT_MS);
      outbox = runOutbox(database, {
        signal: controller.signal,
        batchSize:
          options.OUTBOX_BATCH_SIZE ?? contentOutboxDefaults.OUTBOX_BATCH_SIZE,
        pollMs: options.OUTBOX_POLL_MS ?? contentOutboxDefaults.OUTBOX_POLL_MS,
        decode: decodeOutboxEvent,
        async send(event) {
          if (
            event.subject !== erasureCompletionSubjects.content &&
            event.subject !== exportCompletedSubject('content') &&
            event.subject !== contentItemExpired &&
            event.subject !== mediaPostPublished &&
            !Object.values<string>(contentActivitySubjects).includes(
              event.subject,
            )
          )
            throw new Error('Chủ đề sự kiện Content không hợp lệ.');
          await send(event);
        },
        failed,
      }).catch(() => {
        workerStopped = true;
        failed();
      });
    },
    async isReady() {
      if (
        !settings.ready ||
        !connection ||
        connection.isClosed() ||
        workerStopped
      )
        return false;
      await database.execute(sql`SELECT 1`);
      return true;
    },
    async stop() {
      controller.abort();
      await Promise.all([outbox, consumer, audienceConsumer, releases, purge]);
      await exportWorker;
      settings.stop();
    },
    async close() {
      try {
        await connection?.close();
      } finally {
        await database.close();
      }
    },
  };
}
