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
import { createCursorCodec } from './modules/posts/http/cursor.js';
import { registerPostRoutes } from './modules/posts/http/routes.js';
import { PgPosts } from './modules/posts/infrastructure/pg-posts.js';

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
      registerPostRoutes(server, {
        cursors: createCursorCodec(options.CONTENT_CURSOR_KEY),
        store: new PgPosts(database, () =>
          settings.get('content.confession.roundingMinutes'),
        ),
        confessionsEnabled: () => settings.get('content.confession.enabled'),
        verifyService: createServiceTokenVerifier(serviceName, findKey),
        verifyAccess: createAccessTokenVerifier({
          keyFor: findKey,
          issuer: 'identity',
          audience: 'ltt',
        }),
        limits: () => ({
          maxBody: settings.get('content.post.maxLength'),
          pageSize: settings.get('feed.pageSize'),
          maxPageSize: settings.get('feed.maxPageSize'),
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
