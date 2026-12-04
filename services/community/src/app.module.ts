import { sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import type { ServiceDefinition } from '@ltt/service-kit';

export const serviceName = 'community';

export function createCommunityService(
  database: ServiceDatabase,
): ServiceDefinition {
  return {
    routes() {},
    async initialize() {
      await database.execute(sql`SELECT id FROM groups LIMIT 0`);
    },
    async isReady() {
      await database.execute(sql`SELECT 1`);
      return true;
    },
    async stop() {},
    async close() {
      await database.close();
    },
  };
}
