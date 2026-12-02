import { sampleRecordPayload } from '@ltt/contracts';
import { authenticateBearer } from '@ltt/service-kit';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { SaveRecord } from '../application/save-record.js';

export function registerRecordRoutes(
  server: FastifyInstance,
  records: SaveRecord,
  token: string,
) {
  const authenticate = authenticateBearer(token);
  server.put(
    '/internal/v1/records/:id',
    { config: { permission: 'PLATFORM_ADMIN' } },
    async (request, reply) => {
      if (!authenticate(request.headers.authorization))
        return reply.code(401).send({ code: 'unauthorized' });
      const params = z.object({ id: z.uuid() }).safeParse(request.params);
      const body = sampleRecordPayload.safeParse(request.body);
      if (!params.success || !body.success)
        return reply.code(400).send({ code: 'invalid_request' });
      return records.execute(params.data.id, body.data.label, request.id);
    },
  );
}
