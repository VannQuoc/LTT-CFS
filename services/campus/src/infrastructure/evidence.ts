import {
  moderationCaseClosedPayload,
  eventEnvelope,
  campusModerationRoutes,
  moderationScopeLookup,
  moderationHoldInput,
  moderationCaseParams,
  moderationContentSubject,
  moderationContentVisibility,
  moderationContentVersion,
  moderationHoldResult,
  moderationEvidence,
  moderationContentSubjectResult,
  moderationContentApplied,
  moderationSanctionSubject,
  hasPermission,
  p1Failure,
} from '@ltt/contracts';
import { recordInbox, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import type { ServiceDefinition } from '@ltt/service-kit';
import { z } from 'zod';
import { CampusFailure, requireCampus } from '../application/failure.js';
import { header } from '../http/routes.js';
import type { createUpstream } from './upstream.js';
import { campusConsumer } from './private-data.js';
import { refreshTeacher } from './teachers.js';

type Review = {
  schoolId: string;
  id: string;
  teacherId: string;
  version: number;
  body: string;
  anonymous: boolean;
};
export function registerEvidence(
  server: Parameters<ServiceDefinition['routes']>[0],
  db: ServiceDatabase,
  auth: ReturnType<typeof createUpstream>,
) {
  function route<B>(
    r: (typeof campusModerationRoutes)[keyof typeof campusModerationRoutes],
    input: z.ZodType<B>,
    output: z.ZodType,
    run: (input: B, requestId: string) => Promise<unknown>,
  ) {
    server.route({
      method: r.method,
      url: r.path,
      config: { permission: 'SERVICE', logFailureContext: false },
      async handler(request, reply) {
        void reply.header('cache-control', 'no-store');
        try {
          requireCampus(
            (await auth.verifyService(
              header(request, 'x-service-token'),
              r,
            )) === 'moderation',
            'p1.invalid_session',
          );
          const parsed = input.safeParse(request.body);
          requireCampus(parsed.success, 'p1.invalid_request');
          return reply.send(output.parse(await run(parsed.data, request.id)));
        } catch (error) {
          const problem = p1Failure(
            error instanceof CampusFailure ? error.code : 'p1.unavailable',
          );
          return reply
            .code(problem.status)
            .type('application/problem+json')
            .send(problem);
        }
      },
    });
  }
  const lookup = sql`SELECT t.school_id AS "schoolId", r.public_id AS id, t.id AS "teacherId",
    r.version, r.body, r.is_anonymous AS anonymous
    FROM teacher_reviews r JOIN teachers t ON t.id = r.teacher_id`;
  async function visible(
    target: z.output<typeof moderationScopeLookup>,
    requestId: string,
  ) {
    if (target.targetType !== 'teacher_review') return;
    const [row] =
      await db.execute<Review>(sql`${lookup} WHERE r.public_id = ${target.targetId}
      AND NOT r.hidden AND r.visible`);
    if (!row) return;
    requireCampus(
      hasPermission(
        await auth.permissions(target.reporterId, row.schoolId, requestId),
        'VIEW_SPACE',
      ),
      'p1.not_found',
    );
    return row;
  }
  route(
    campusModerationRoutes.version,
    moderationScopeLookup,
    moderationContentVersion,
    async (b, requestId) => {
      const row = await visible(b, requestId);
      return {
        item: row
          ? {
              canonicalId: row.id,
              version: row.version,
              visible: true,
              scope: { tier: 'school', scopeId: row.schoolId },
            }
          : null,
      };
    },
  );
  route(
    campusModerationRoutes.hold,
    moderationHoldInput,
    moderationHoldResult,
    async (b, requestId) => {
      const row = await visible(b, requestId);
      if (!row) return { available: false };
      return db.transaction(async (tx) => {
        await tx.execute(
          sql`SELECT id FROM teachers WHERE id = ${row.teacherId} FOR UPDATE`,
        );
        await tx.execute(sql`INSERT INTO teacher_review_holds (case_id, public_id, school_id, version, body, anonymous)
        SELECT ${b.caseId}, r.public_id, ${row.schoolId}, v.version, v.body, r.is_anonymous
        FROM teacher_reviews r JOIN teacher_review_versions v ON v.review_id = r.id
        WHERE r.public_id = ${b.targetId} AND v.version = ${b.version}
          AND NOT r.hidden AND r.visible ON CONFLICT (case_id) DO NOTHING`);
        const [hold] = await tx.execute(sql`SELECT 1 FROM teacher_review_holds
        WHERE case_id = ${b.caseId} AND public_id = ${b.targetId} AND version = ${b.version}`);
        return hold
          ? {
              available: true,
              reach: 0,
              scope: { tier: 'school', scopeId: row.schoolId },
            }
          : { available: false };
      });
    },
  );
  route(
    campusModerationRoutes.evidence,
    moderationCaseParams,
    moderationEvidence,
    async ({ caseId }) => {
      const [evidence] =
        await db.execute(sql`SELECT h.body, h.version, h.anonymous,
      CASE WHEN r.id IS NULL THEN 'removed' WHEN r.hidden THEN 'hidden' ELSE 'visible' END AS state
      FROM teacher_review_holds h LEFT JOIN teacher_reviews r ON r.public_id = h.public_id
      WHERE h.case_id = ${caseId}`);
      return { evidence: evidence ?? null };
    },
  );
  route(
    campusModerationRoutes.subject,
    moderationContentSubject,
    moderationContentSubjectResult,
    async ({ caseId, userId }) => {
      const [author] = await db.execute(sql`SELECT 1 FROM teacher_review_holds h
      JOIN teacher_reviews r ON r.public_id = h.public_id
      JOIN teacher_review_authorship a ON a.review_id = r.id
      WHERE h.case_id = ${caseId} AND a.user_id = ${userId}`);
      return { owns: !!author };
    },
  );
  route(
    campusModerationRoutes.sanctionSubject,
    moderationCaseParams,
    moderationSanctionSubject,
    async () => ({ userId: null }),
  );
  route(
    campusModerationRoutes.visibility,
    moderationContentVisibility,
    moderationContentApplied,
    async (b) =>
      db.transaction(async (tx) => {
        const [target] = await tx.execute<Review>(sql`${lookup}
        JOIN teacher_review_holds h ON h.public_id = r.public_id WHERE h.case_id = ${b.caseId}`);
        if (!target) return { applied: true };
        await tx.execute(
          sql`SELECT id FROM teachers WHERE id = ${target.teacherId} FOR UPDATE`,
        );
        const [operation] =
          await tx.execute(sql`INSERT INTO teacher_review_actions (operation_id, case_id)
        VALUES (${b.operationId}, ${b.caseId}) ON CONFLICT DO NOTHING RETURNING operation_id`);
        if (!operation) return { applied: true };
        await tx.execute(
          sql`UPDATE teacher_reviews SET hidden = ${b.mode !== 'restore'} WHERE public_id = ${target.id}`,
        );
        await refreshTeacher(tx, target.teacherId);
        return { applied: true };
      }),
  );
}

export async function closeHold(db: ServiceDatabase, event: unknown) {
  const parsed = eventEnvelope
    .extend({ payload: moderationCaseClosedPayload })
    .parse(event);
  const { caseId, outcome, closedAt, targetType } = parsed.payload;
  if (targetType !== 'teacher_review') return;
  await db.transaction(async (tx) => {
    if (!(await recordInbox(tx, campusConsumer, parsed.event_id))) return;
    if (outcome === 'no_violation') {
      await tx.execute(
        sql`DELETE FROM teacher_review_holds WHERE case_id = ${caseId}`,
      );
      return;
    }
    await tx.execute(
      sql`UPDATE teacher_review_holds SET closed_at = ${closedAt}::timestamptz WHERE case_id = ${caseId}`,
    );
  });
}
