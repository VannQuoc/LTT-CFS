import { sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import {
  createAccessTokenVerifier,
  createNatsConnector,
  createServiceTokenVerifier,
  NatsSettingsTransport,
  openNatsServiceTokenKeys,
  SettingsClient,
} from '@ltt/service-kit';
import type { createLogger, ServiceDefinition } from '@ltt/service-kit';
import type { env } from './env.js';
import { registerCommentRoutes } from './modules/comments/http/routes.js';
import { PgComments } from './modules/comments/infrastructure/pg-comments.js';
import { createCursorCodec } from './modules/posts/http/cursor.js';
import { registerPostRoutes } from './modules/posts/http/routes.js';
import { PgPosts } from './modules/posts/infrastructure/pg-posts.js';
import { registerReactionRoutes } from './modules/reactions/http/routes.js';
import { PgReactions } from './modules/reactions/infrastructure/pg-reactions.js';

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
      const roundingMinutes = () =>
        settings.get('content.confession.roundingMinutes');
      registerPostRoutes(server, {
        cursors,
        store: new PgPosts(database, roundingMinutes),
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
        store: new PgComments(database, roundingMinutes),
        verifyService,
        verifyAccess,
        limits: () => ({
          maxBody: settings.get('content.comment.maxLength'),
          pageSize: settings.get('content.comment.pageSize'),
          maxPageSize: settings.get('content.comment.maxPageSize'),
        }),
      });
      registerReactionRoutes(server, {
        store: new PgReactions(database),
        verifyService,
        verifyAccess,
        limits: () => ({
          kinds: settings.get('content.reaction.kinds'),
          maxBatch: settings.get('content.reaction.maxBatch'),
        }),
      });
    },
    async initialize() {
      await database.execute(sql`SELECT id FROM posts LIMIT 0`);
      connection = await open(true);
      keyFor = await openNatsServiceTokenKeys(connection);
      await settings.start();
    },
    async isReady() {
      if (!settings.ready || !connection || connection.isClosed()) return false;
      await database.execute(sql`SELECT 1`);
      return true;
    },
    async stop() {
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
