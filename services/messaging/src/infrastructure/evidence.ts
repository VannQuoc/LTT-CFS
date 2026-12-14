import {
  mediaAccepted,
  mediaEvidenceResult,
  mediaServiceRoutes,
  messagingModerationRoutes,
  messagingSubjects,
  moderationCaseParams,
  moderationContentSubject,
  moderationContentVisibility,
  moderationHoldInput,
  moderationTarget,
  p1Failure,
} from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import { createServiceTokenSigner } from '@ltt/service-kit';
import type {
  createServiceTokenVerifier,
  ServiceDefinition,
} from '@ltt/service-kit';
import { z } from 'zod';
import { emitMessaging } from './store.js';

const reportTarget = moderationTarget.extend({ reporterId: z.uuid() });
const revision = 1;
const platform = { tier: 'platform' } as const;

function target(
  db: DbSession,
  reporter: string,
  message: string,
  lock = false,
) {
  return db.execute<{ id: string; hidden: boolean }>(sql`
    SELECT x.id, x.view_once_hidden AS hidden FROM messages x JOIN conversation_members m
      ON x.conversation_id = m.conversation_id AND m.user_id = ${reporter}
    WHERE x.id = ${message} AND x.view_once_expires_at IS NOT NULL AND x.sender_id <> ${reporter}
      AND (x.view_once_delete_at > statement_timestamp() OR EXISTS (
        SELECT 1 FROM message_evidence_holds h WHERE h.message_id = x.id))
      AND m.state IN ('active', 'left') AND x.seq <= coalesce(m.left_seq, x.seq)
    ${lock ? sql`FOR UPDATE OF x` : sql``}
  `);
}

export function registerMessagingEvidence(
  server: Parameters<ServiceDefinition['routes']>[0],
  db: ServiceDatabase,
  verify: ReturnType<typeof createServiceTokenVerifier>,
  options: { origin: string; key: string; timeout: () => number },
) {
  const sign = createServiceTokenSigner('messaging', options.key);
  const media = async <R>(
    route: typeof mediaServiceRoutes.hold | typeof mediaServiceRoutes.evidence,
    body: object,
    schema: z.ZodType<R>,
  ) => {
    const reply = await fetch(new URL(route.path, options.origin), {
      method: route.method,
      signal: AbortSignal.timeout(options.timeout()),
      headers: {
        'x-service-token': sign(route.target),
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!reply.ok) {
      await reply.body?.cancel();
      throw new Error('Media chưa giữ được bằng chứng.');
    }
    return schema.parse(await reply.json());
  };
  for (const route of Object.values(messagingModerationRoutes)) {
    server.route({
      method: route.method,
      url: route.path,
      config: { permission: route.permission, logFailureContext: false },
      async handler(request, reply) {
        void reply.header('cache-control', 'no-store');
        const fail = (code: Parameters<typeof p1Failure>[0]) => {
          const problem = p1Failure(code);
          return reply
            .code(problem.status)
            .type('application/problem+json')
            .send(problem);
        };
        try {
          const token = request.headers['x-service-token'];
          if (
            typeof token !== 'string' ||
            (await verify(token, route)) !== 'moderation'
          )
            return fail('p1.invalid_session');
          switch (route) {
            case messagingModerationRoutes.version: {
              const input = reportTarget.safeParse(request.body);
              if (!input.success || input.data.targetType !== 'message')
                return fail('p1.invalid_request');
              const [row] = await target(
                db,
                input.data.reporterId,
                input.data.targetId,
              );
              return {
                item: row
                  ? {
                      canonicalId: row.id,
                      version: revision,
                      scope: platform,
                      visible: true,
                      audienceChecked: true,
                    }
                  : null,
              };
            }
            case messagingModerationRoutes.hold: {
              const input = moderationHoldInput.safeParse(request.body);
              if (
                !input.success ||
                input.data.targetType !== 'message' ||
                input.data.version !== revision
              )
                return fail('p1.invalid_request');
              const { caseId, targetId, reporterId } = input.data;
              return await db.transaction(async (tx) => {
                const [row] = await target(tx, reporterId, targetId, true);
                if (!row) return { available: false };
                const stored = await media(
                  mediaServiceRoutes.hold,
                  { caseId, targetId },
                  mediaAccepted,
                );
                if (!stored.accepted) return { available: false };
                await tx.execute(sql`INSERT INTO message_evidence_holds (case_id, message_id)
                  VALUES (${caseId}, ${targetId}) ON CONFLICT DO NOTHING`);
                return { available: true, scope: platform, reach: 0 };
              });
            }
            case messagingModerationRoutes.evidence: {
              const input = moderationCaseParams.safeParse(request.body);
              if (!input.success) return fail('p1.invalid_request');
              const [row] = await db.execute<{
                hidden: boolean;
                expired: boolean;
              }>(sql`
                SELECT x.view_once_hidden AS hidden, x.view_once_expires_at <= now() AS expired
                FROM message_evidence_holds h JOIN messages x ON x.id = h.message_id WHERE h.case_id = ${input.data.caseId}
              `);
              if (!row) return { evidence: null };
              return {
                evidence: {
                  body: 'Ảnh xem một lần',
                  anonymous: false,
                  version: revision,
                  state: row.expired
                    ? 'expired'
                    : row.hidden
                      ? 'hidden'
                      : 'visible',
                },
                media: await media(
                  mediaServiceRoutes.evidence,
                  input.data,
                  mediaEvidenceResult,
                ),
              };
            }
            case messagingModerationRoutes.subject: {
              const input = moderationContentSubject.safeParse(request.body);
              if (!input.success) return fail('p1.invalid_request');
              const [row] =
                await db.execute(sql`SELECT 1 FROM message_evidence_holds h
                JOIN messages x ON x.id = h.message_id WHERE h.case_id = ${input.data.caseId} AND x.sender_id = ${input.data.userId}`);
              return { owns: Boolean(row) };
            }
            case messagingModerationRoutes.sanctionSubject:
              return { userId: null };
            case messagingModerationRoutes.visibility: {
              const input = moderationContentVisibility.safeParse(request.body);
              if (!input.success) return fail('p1.invalid_request');
              const { caseId, mode } = input.data;
              return await db.transaction(async (tx) => {
                const [current] = await tx.execute<{
                  id: string;
                  conversationId: string;
                }>(sql`
                  SELECT x.id, x.conversation_id AS "conversationId"
                  FROM message_evidence_holds h JOIN messages x ON x.id = h.message_id WHERE h.case_id = ${caseId}
                `);
                if (!current) return { applied: false };
                await tx.execute(
                  sql`SELECT 1 FROM conversations WHERE id = ${current.conversationId} FOR UPDATE`,
                );
                const hidden = mode !== 'restore';
                const [changed] = await tx.execute<{
                  mediaId: string;
                  expiresAt: string;
                }>(sql`
                  UPDATE messages SET view_once_hidden = ${hidden} WHERE id = ${current.id}
                    AND view_once_hidden IS DISTINCT FROM ${hidden}
                  RETURNING media_id AS "mediaId", to_char(view_once_expires_at AT TIME ZONE 'UTC',
                    'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "expiresAt"
                `);
                if (changed?.mediaId)
                  await emitMessaging(
                    tx,
                    current.conversationId,
                    hidden
                      ? messagingSubjects.recalled
                      : messagingSubjects.sent,
                    {
                      messageId: current.id,
                      mediaId: changed.mediaId,
                      expiresAt: changed.expiresAt,
                    },
                  );
                return { applied: true };
              });
            }
          }
        } catch {
          return fail('p1.unavailable');
        }
      },
    });
  }
}
