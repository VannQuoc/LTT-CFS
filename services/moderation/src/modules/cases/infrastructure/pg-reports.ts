import { randomUUID } from 'node:crypto';
import {
  moderationCaseOpened,
  moderationCaseOpenedPayload,
} from '@ltt/contracts';
import { enqueue, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import type {
  EvidenceHold,
  ReportLimits,
  ReportStore,
} from '../application/report.js';
import { prioritizeReport } from '../domain/priority.js';
import type { ModerationReport } from '../domain/report.js';

const priorityOrder = { normal: 0, high: 1, urgent: 2 };

type CaseRow = {
  id: string;
  status: 'pending' | 'open';
  target_version: number;
  report_count: number;
  reach: number;
};

export class PgReports implements ReportStore {
  private readonly db: ServiceDatabase;

  constructor(db: ServiceDatabase) {
    this.db = db;
  }

  async submit(
    reporterId: string,
    report: ModerationReport,
    limits: ReportLimits,
    hold: (caseId: string, version: number) => Promise<EvidenceHold>,
  ) {
    const { targetId, targetType, version, reason, note } = report;
    const target = `${targetType}:${targetId}`;
    const reserved = await this.db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${reporterId}, 0))`,
      );
      const [existing] = await tx.execute<{ id: string }>(sql`
        SELECT reports.id FROM reports JOIN cases ON cases.id = reports.case_id
        WHERE cases.target_type = ${targetType} AND cases.target_id = ${targetId}
          AND cases.status = 'open' AND reports.reporter_id = ${reporterId}
      `);
      if (existing) return existing;
      const [erased] = await tx.execute(sql`
        SELECT 1 FROM erased_reporters WHERE user_id = ${reporterId}
      `);
      if (erased) return 'erased' as const;
      const [quota] = await tx.execute<{ used: number }>(sql`
        SELECT count(*)::integer AS used FROM reports
        WHERE reporter_id = ${reporterId}
          AND created_at > now() - make_interval(mins => ${limits.windowMinutes})
      `);
      if ((quota?.used ?? 0) >= limits.count) return 'rate_limited' as const;
      await tx.execute(sql`
        INSERT INTO cases (target_type, target_id, target_version, tier)
        VALUES (${targetType}, ${targetId}, ${version}, 'platform')
        ON CONFLICT (target_type, target_id) WHERE status IN ('pending', 'open') DO NOTHING
      `);
    });
    if (reserved) return reserved;

    return this.db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${reporterId}, 0))`,
      );
      const [erased] = await tx.execute(sql`
        SELECT 1 FROM erased_reporters WHERE user_id = ${reporterId}
      `);
      if (erased) return 'erased' as const;

      // Khoá đích phối hợp với đường đóng hồ sơ, kể cả khi hai yêu cầu chạy trên hai replica.
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${target}, 1))`,
      );
      const [current] = await tx.execute<CaseRow>(sql`
        SELECT id, status, target_version, report_count, reach FROM cases
        WHERE target_type = ${targetType} AND target_id = ${targetId}
          AND status IN ('pending', 'open') FOR UPDATE
      `);
      if (!current) throw new Error('Hồ sơ vừa đóng.');

      const [previous] = await tx.execute<{ id: string }>(sql`
        SELECT id FROM reports WHERE case_id = ${current.id} AND reporter_id = ${reporterId}
      `);
      if (previous) return previous;

      const [quota] = await tx.execute<{ used: number }>(sql`
        SELECT count(*)::integer AS used FROM reports
        WHERE reporter_id = ${reporterId}
          AND created_at > now() - make_interval(mins => ${limits.windowMinutes})
      `);
      if ((quota?.used ?? 0) >= limits.count) return 'rate_limited' as const;

      let reach = current.reach;
      if (current.status === 'pending') {
        const evidence = await hold(current.id, current.target_version);
        const groupId = evidence.available ? evidence.groupId : null;
        const schoolId = evidence.available ? evidence.schoolId : null;
        const tier =
          groupId && groupId !== schoolId
            ? 'group'
            : schoolId
              ? 'school'
              : 'platform';
        reach = evidence.available ? evidence.reach : 0;
        await tx.execute(sql`
          UPDATE cases SET status = 'open', opened_at = now(), tier = ${tier},
            group_id = ${groupId}, school_id = ${schoolId}, evidence_available = ${evidence.available},
            reach = ${reach}
          WHERE id = ${current.id}
        `);
        await enqueue(tx, {
          subject: moderationCaseOpened,
          envelope: {
            event_id: randomUUID(),
            entity_id: current.id,
            version: 1,
            payload: moderationCaseOpenedPayload.parse({
              caseId: current.id,
              targetId,
              targetType,
              version: current.target_version,
              evidenceAvailable: evidence.available,
            }),
          },
          trace: {},
        });
      }
      const priority = prioritizeReport(
        reason,
        current.report_count + 1,
        reach,
        {
          reports: limits.highPriorityReports,
          reach: limits.highPriorityReach,
        },
      );
      await tx.execute(sql`
        UPDATE cases SET priority = greatest(priority, ${priorityOrder[priority]}::smallint),
          report_count = report_count + 1 WHERE id = ${current.id}
      `);
      const [receipt] = await tx.execute<{ id: string }>(sql`
        INSERT INTO reports (case_id, reporter_id, reason, note)
        VALUES (${current.id}, ${reporterId}, ${reason}, ${note ?? null})
        RETURNING id
      `);
      if (!receipt) throw new Error('Thiếu biên nhận báo cáo.');
      return receipt;
    });
  }
}
