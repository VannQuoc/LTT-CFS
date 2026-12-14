import { randomUUID } from 'node:crypto';
import {
  activityEvent,
  moderationActivitySubject,
  moderationCaseClosed,
  moderationCaseClosedPayload,
  settingsRegistry,
} from '@ltt/contracts';
import type {
  moderationAction,
  moderationClose,
  moderationAppealDecision,
  ModerationRule,
} from '@ltt/contracts';
import { enqueue, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import type { z } from 'zod';
import { requireCase } from './failure.js';
import type { Actor, Scope } from './upstream.js';

type Action = z.output<typeof moderationAction>;
type Closing = z.output<typeof moderationClose>;
type AppealDecision = z.output<typeof moderationAppealDecision>;
type RuleList = (schoolId: string | null) => readonly ModerationRule[];
type Tx = Pick<ServiceDatabase, 'execute'>;
export type CaseRow = {
  id: string;
  target_type: 'post' | 'comment' | 'teacher_review' | 'message';
  target_id: string;
  target_version: number;
  tier: Scope['tier'];
  group_id: string | null;
  school_id: string | null;
  priority: 0 | 1 | 2;
  report_count: number;
  evidence_available: boolean;
  status: 'open' | 'closed';
  outcome: Closing['outcome'] | null;
  decided_by: string | null;
  assignee_id: string | null;
  claimed_until: string | null;
  opened_at: string;
  closed_at: string | null;
  active_claim: boolean;
  overdue: boolean;
};
const visibilityFlags = {
  post: 'MANAGE_POSTS',
  comment: 'MANAGE_COMMENTS',
  teacher_review: 'MODERATE_REPORTS',
  message: 'MODERATE_REPORTS',
} as const;
const visibilityPermission = (row: CaseRow) => visibilityFlags[row.target_type];

type PreviousAction = {
  id: string;
  actor_id: string | null;
  kind: Action['kind'];
  duration_minutes: number | null;
};
type Limits = {
  claim: number;
  page: number;
  urgent: number;
  urgentGuidance: string;
  high: number;
  normal: number;
  appeal: number;
};
export type Effects = {
  read(row: CaseRow): Promise<unknown>;
  owns(row: CaseRow, userId: string): Promise<boolean>;
  apply(
    row: CaseRow,
    kind: Action['kind'],
    operationId: string,
    duration?: number,
  ): Promise<boolean>;
  reverse(
    row: CaseRow,
    action: PreviousAction,
    operationId: string,
    duration?: number,
  ): Promise<void>;
};

export function scopeOf(row: CaseRow): Scope {
  const scopeId = row.tier === 'school' ? row.school_id : row.group_id;
  if (row.tier === 'platform') return { tier: 'platform' };
  requireCase(scopeId, 'p1.unavailable');
  return { tier: row.tier, scopeId };
}

function present(row: CaseRow, userId: string, urgentGuidance: string) {
  return {
    id: row.id,
    targetType: row.target_type,
    targetId: row.target_id,
    version: row.target_version,
    scope: scopeOf(row),
    priority: (['normal', 'high', 'urgent'] as const)[row.priority],
    reportCount: row.report_count,
    evidenceAvailable: row.evidence_available,
    openedAt: new Date(row.opened_at).toISOString(),
    claimedByMe: row.active_claim && row.assignee_id === userId,
    claimedUntil: row.active_claim
      ? row.claimed_until && new Date(row.claimed_until).toISOString()
      : null,
    overdue: row.overdue,
    guidance: row.priority === 2 ? urgentGuidance : null,
  };
}

async function audit(tx: Tx, caseId: string, userId: string, kind: string) {
  await tx.execute(sql`INSERT INTO audit_log (case_id, actor_id, kind)
    VALUES (${caseId}, ${userId}, ${kind})`);
}

export class PgCases {
  private readonly db: ServiceDatabase;
  private readonly limits: Limits;
  private readonly rules: RuleList;

  constructor(
    db: ServiceDatabase,
    limits: Limits,
    rules: RuleList = () => settingsRegistry['moderation.rules'].default,
  ) {
    this.db = db;
    this.limits = limits;
    this.rules = rules;
  }

  static async purge(
    db: ServiceDatabase,
    limits: { cases: number; audit: number; batch: number },
  ) {
    await db.transaction(async (tx) => {
      const rows = await tx.execute<{ id: string }>(sql`
        SELECT id FROM cases WHERE status = 'closed' AND archived_at IS NULL
          AND closed_at < now() - make_interval(days => ${limits.cases})
        ORDER BY closed_at LIMIT ${limits.batch} FOR UPDATE SKIP LOCKED`);
      for (const { id } of rows) {
        await tx.execute(
          sql`UPDATE reports SET reporter_id = NULL, note = NULL, rule_id = NULL WHERE case_id = ${id}`,
        );
        await tx.execute(
          sql`UPDATE actions SET actor_id = NULL, rule = NULL, reason = NULL, rule_id = NULL WHERE case_id = ${id}`,
        );
        await tx.execute(sql`DELETE FROM appeals WHERE case_id = ${id}`);
        await tx.execute(sql`UPDATE cases SET archived_at = now(), target_id = '00000000-0000-0000-0000-000000000000',
          assignee_id = NULL, claimed_until = NULL, decided_by = NULL, group_id = NULL, school_id = NULL,
          tier = 'platform' WHERE id = ${id}`);
      }
      await tx.execute(sql`DELETE FROM audit_log WHERE id IN (
        SELECT id FROM audit_log WHERE created_at < now() - make_interval(days => ${limits.audit})
        ORDER BY created_at LIMIT ${limits.batch} FOR UPDATE SKIP LOCKED)`);
    });
  }

  private overdue() {
    return sql`opened_at <= now() - make_interval(mins => CASE priority
      WHEN 2 THEN ${this.limits.urgent}::integer WHEN 1 THEN ${this.limits.high}::integer
      ELSE ${this.limits.normal}::integer END)`;
  }

  async queue(actor: Actor, scope: Scope, offset: number, appeals: boolean) {
    let types = sql`true`;
    if (scope.tier === 'group') {
      const posts = await actor.allowed(scope, 'MANAGE_POSTS');
      const comments = await actor.allowed(scope, 'MANAGE_COMMENTS');
      requireCase(posts || comments, 'p1.forbidden');
      types = sql`((target_type = 'post' AND ${posts}) OR (target_type = 'comment' AND ${comments}))`;
    } else {
      await actor.authorize(scope, 'MODERATE_REPORTS');
    }
    const overdue = this.overdue();
    const scopeFilter =
      scope.tier === 'platform'
        ? sql`(tier = 'platform' OR (${overdue}) OR ${appeals})`
        : scope.tier === 'school'
          ? sql`school_id = ${scope.scopeId} AND (tier = 'school' OR (${overdue}) OR ${appeals})`
          : sql`tier = 'group' AND group_id = ${scope.scopeId}`;
    const state = appeals
      ? sql`status = 'closed' AND decided_by <> ${actor.userId} AND NOT EXISTS (
          SELECT 1 FROM actions WHERE case_id = cases.id AND actor_id = ${actor.userId}
        ) AND EXISTS (
          SELECT 1 FROM appeals a WHERE a.case_id = cases.id AND a.decided_at IS NULL AND a.user_id IS DISTINCT FROM ${actor.userId})`
      : sql`status = 'open'`;
    const rows = await this.db.execute<CaseRow>(sql`
      SELECT *, coalesce(claimed_until > clock_timestamp(), false) AS active_claim, (${overdue}) AS overdue
      FROM cases WHERE archived_at IS NULL AND ${state} AND ${scopeFilter} AND ${types}
      ORDER BY priority DESC, opened_at, id LIMIT ${this.limits.page + 1} OFFSET ${offset}
    `);
    return {
      items: rows
        .slice(0, this.limits.page)
        .map((row) => present(row, actor.userId, this.limits.urgentGuidance)),
      nextOffset:
        rows.length > this.limits.page ? offset + this.limits.page : null,
    };
  }

  private async find(tx: Tx, id: string) {
    const [row] = await tx.execute<CaseRow>(sql`SELECT *,
      coalesce(claimed_until > clock_timestamp(), false) AS active_claim, (${this.overdue()}) AS overdue
      FROM cases WHERE id = ${id} AND status IN ('open', 'closed') AND archived_at IS NULL
      FOR UPDATE`);
    requireCase(row, 'p1.not_found');
    return row;
  }

  private async handlingScope(
    actor: Actor,
    row: CaseRow,
    flag:
      | 'MODERATE_REPORTS'
      | 'MANAGE_POSTS'
      | 'MANAGE_COMMENTS'
      | 'BAN_MEMBERS'
      | 'TIMEOUT_MEMBERS' = 'MODERATE_REPORTS',
  ) {
    const local = scopeOf(row);
    const base =
      local.tier === 'group'
        ? row.target_type === 'post'
          ? 'MANAGE_POSTS'
          : 'MANAGE_COMMENTS'
        : 'MODERATE_REPORTS';
    const needed = flag === 'MODERATE_REPORTS' ? base : flag;
    if (
      (await actor.allowed(local, base)) &&
      (base === needed || (await actor.allowed(local, needed)))
    ) {
      if (
        local.tier === 'school' &&
        (flag === 'BAN_MEMBERS' || flag === 'TIMEOUT_MEMBERS')
      )
        await actor.authorize(local, 'SANCTION_USERS');
      return local;
    }
    if (row.overdue || row.status === 'closed') {
      if (local.tier === 'group' && row.school_id) {
        const school = { tier: 'school', scopeId: row.school_id } as const;
        if (
          (await actor.allowed(school, 'MODERATE_REPORTS')) &&
          (await actor.allowed(school, flag))
        ) {
          if (flag === 'BAN_MEMBERS' || flag === 'TIMEOUT_MEMBERS')
            await actor.authorize(school, 'SANCTION_USERS');
          return school;
        }
      }
      if (actor.access.systemAdmin) {
        await actor.authorize({ tier: 'platform' }, flag);
        return { tier: 'platform' } as const;
      }
    }
    await actor.authorize(local, base);
    await actor.authorize(local, needed);
    return local;
  }

  private async reviewable(tx: Tx, row: CaseRow, actor: Actor) {
    requireCase(row.decided_by !== actor.userId, 'p1.forbidden');
    const [participated] = await tx.execute(sql`SELECT 1 FROM actions
      WHERE case_id = ${row.id} AND actor_id = ${actor.userId} LIMIT 1`);
    requireCase(!participated, 'p1.forbidden');
    const [appeal] = await tx.execute<{ id: string; user_id: string | null }>(
      sql`SELECT id, user_id FROM appeals WHERE case_id = ${row.id} AND decided_at IS NULL`,
    );
    requireCase(appeal, 'p1.not_found');
    requireCase(
      appeal.user_id && appeal.user_id !== actor.userId,
      'p1.forbidden',
    );
    return appeal;
  }

  private async handling(tx: Tx, row: CaseRow, actor: Actor) {
    await this.handlingScope(actor, row);
    if (row.status === 'closed') await this.reviewable(tx, row, actor);
    requireCase(
      row.active_claim && row.assignee_id === actor.userId,
      'p1.forbidden',
    );
  }

  async claim(actor: Actor, id: string) {
    return this.db.transaction(async (tx) => {
      const row = await this.find(tx, id);
      await this.handlingScope(actor, row);
      if (row.status === 'closed') await this.reviewable(tx, row, actor);
      requireCase(
        !row.active_claim || row.assignee_id === actor.userId,
        'p1.conflict',
      );
      const [claim] = await tx.execute<{ claimed_until: string }>(sql`
        UPDATE cases SET assignee_id = ${actor.userId},
          claimed_until = clock_timestamp() + make_interval(mins => ${this.limits.claim})
        WHERE id = ${id} RETURNING claimed_until
      `);
      requireCase(claim, 'p1.unavailable');
      await audit(tx, id, actor.userId, 'case.claim');
      return present(
        { ...row, ...claim, assignee_id: actor.userId, active_claim: true },
        actor.userId,
        this.limits.urgentGuidance,
      );
    });
  }

  async history(actor: Actor, id: string, ownDecision?: Effects) {
    return this.db.transaction(async (tx) => {
      const row = await this.find(tx, id);
      if (ownDecision) {
        requireCase(
          row.status === 'closed' &&
            row.outcome === 'violation' &&
            (await ownDecision.owns(row, actor.userId)),
          'p1.not_found',
        );
      } else {
        await this.handling(tx, row, actor);
      }
      const actions = await tx.execute<{
        kind: string;
        rule: string;
        rule_id: string | null;
        reason: string;
        created_at: string;
      }>(sql`
        SELECT kind, rule, rule_id, reason, created_at FROM actions WHERE case_id = ${id}
        ORDER BY created_at, id`);
      const [appeal] = await tx.execute(sql`
        SELECT body, result FROM appeals WHERE case_id = ${id}`);
      return {
        actions: actions.map(({ kind, rule, rule_id, reason, created_at }) => ({
          kind,
          rule,
          ...(rule_id && { ruleId: rule_id }),
          reason,
          at: new Date(created_at).toISOString(),
        })),
        appeal: appeal ?? null,
      };
    });
  }

  async evidence(actor: Actor, id: string, effects: Effects) {
    return this.db.transaction(async (tx) => {
      const row = await this.find(tx, id);
      await this.handling(tx, row, actor);
      const result = await effects.read(row);
      await audit(tx, id, actor.userId, 'evidence.read');
      return result;
    });
  }

  async caseRules(actor: Actor, id: string) {
    return this.db.transaction(async (tx) => {
      const row = await this.find(tx, id);
      await this.handlingScope(actor, row);
      return { items: this.rules(row.school_id) };
    });
  }

  private ruleTitle(row: CaseRow, input: Pick<Action, 'rule' | 'ruleId'>) {
    if (input.ruleId === undefined) {
      requireCase(input.rule, 'p1.invalid_request');
      return input.rule;
    }
    const rule = this.rules(row.school_id).find(
      ({ id, active }) => id === input.ruleId && active,
    );
    requireCase(rule, 'p1.invalid_request');
    return rule.title;
  }

  async action(actor: Actor, id: string, input: Action, effects: Effects) {
    return this.db.transaction(async (tx) => {
      const row = await this.find(tx, id);
      requireCase(row.status === 'open', 'p1.conflict');
      await this.handling(tx, row, actor);
      const { operationId, kind, ruleId, durationMinutes } = input;
      const reason = input.note ?? input.reason ?? '';
      const [existing] = await tx.execute<{ id: string }>(sql`
        SELECT id FROM actions WHERE id = ${operationId} AND case_id = ${id}
          AND actor_id = ${actor.userId} AND kind = ${kind} AND reason = ${reason}
          AND rule_id IS NOT DISTINCT FROM ${ruleId ?? null}::text
          AND (${ruleId ?? null}::text IS NOT NULL OR rule = ${input.rule ?? null})
          AND duration_minutes IS NOT DISTINCT FROM ${durationMinutes ?? null}::integer`);
      if (existing) return existing;
      await tx.execute(sql`INSERT INTO actions
        (id, case_id, actor_id, kind, rule, reason, duration_minutes, rule_id)
        VALUES (${operationId}, ${id}, ${actor.userId}, ${kind}, ${this.ruleTitle(row, input)}, ${reason}, ${durationMinutes ?? null}, ${ruleId ?? null})`);
      await this.handlingScope(
        actor,
        row,
        kind === 'ban'
          ? 'BAN_MEMBERS'
          : kind === 'timeout'
            ? 'TIMEOUT_MEMBERS'
            : kind === 'warn'
              ? 'MODERATE_REPORTS'
              : visibilityPermission(row),
      );
      requireCase(
        kind === 'warn' ||
          (await effects.apply(row, kind, operationId, durationMinutes)),
        'p1.conflict',
      );
      await audit(tx, id, actor.userId, `action.${kind}`);
      return { id: operationId };
    });
  }

  async close(actor: Actor, id: string, input: Closing, effects: Effects) {
    return this.db.transaction(async (tx) => {
      const row = await this.find(tx, id);
      if (row.status === 'closed') {
        requireCase(
          row.decided_by === actor.userId && row.outcome === input.outcome,
          'p1.conflict',
        );
        await this.handlingScope(actor, row);
        return { id };
      }
      await this.handling(tx, row, actor);
      const rule = this.ruleTitle(row, input);
      const [last] = await tx.execute<{
        kind: string;
      }>(sql`SELECT kind FROM actions
        WHERE case_id = ${id} AND kind IN ('hide', 'remove', 'restore')
        ORDER BY created_at DESC, id DESC LIMIT 1`);
      if (input.outcome === 'no_violation') {
        const [sanction] = await tx.execute(sql`SELECT 1 FROM actions
          WHERE case_id = ${id} AND kind IN ('warn', 'timeout', 'ban') LIMIT 1`);
        requireCase(!sanction, 'p1.conflict');
      }
      if (
        last?.kind === 'hide' ||
        (last?.kind === 'remove' && input.outcome === 'no_violation')
      ) {
        await this.handlingScope(actor, row, visibilityPermission(row));
        await effects.apply(row, 'restore', id);
      }
      const [closed] = await tx.execute<{ closed_at: string }>(sql`
        UPDATE cases SET status = 'closed', outcome = ${input.outcome},
          closed_at = clock_timestamp(), decided_by = ${actor.userId},
          assignee_id = NULL, claimed_until = NULL
        WHERE id = ${id} RETURNING closed_at
      `);
      requireCase(closed, 'p1.unavailable');
      await tx.execute(sql`INSERT INTO actions (id, case_id, actor_id, kind, rule, reason, rule_id)
        VALUES (${randomUUID()}, ${id}, ${actor.userId}, 'close', ${rule}, ${input.note ?? input.reason ?? ''}, ${input.ruleId ?? null})`);
      await audit(tx, id, actor.userId, 'case.close');
      await enqueue(tx, {
        subject: moderationCaseClosed,
        envelope: {
          event_id: randomUUID(),
          entity_id: id,
          version: 2,
          payload: moderationCaseClosedPayload.parse({
            caseId: id,
            targetType: row.target_type,
            targetId: row.target_id,
            outcome: input.outcome,
            closedAt: new Date(closed.closed_at).toISOString(),
          }),
        },
        trace: {},
      });
      return { id };
    });
  }

  async appeal(actor: Actor, id: string, body: string, effects: Effects) {
    return this.db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${actor.userId}, 0))`,
      );
      const [erased] = await tx.execute(
        sql`SELECT 1 FROM erased_reporters WHERE user_id = ${actor.userId}`,
      );
      requireCase(!erased, 'p1.invalid_session');
      const row = await this.find(tx, id);
      requireCase(
        row.status === 'closed' &&
          row.outcome === 'violation' &&
          (await effects.owns(row, actor.userId)),
        'p1.not_found',
      );
      const [eligible] =
        await tx.execute(sql`SELECT 1 FROM actions WHERE case_id = ${id}
        AND kind IN ('remove', 'warn', 'timeout', 'ban') LIMIT 1`);
      requireCase(eligible, 'moderation.appeal_closed');
      const [within] = await tx.execute(sql`SELECT 1 FROM cases WHERE id = ${id}
        AND closed_at + make_interval(days => ${this.limits.appeal}) >= now()`);
      requireCase(within, 'moderation.appeal_closed');
      const [appeal] = await tx.execute<{ id: string }>(sql`
        INSERT INTO appeals (case_id, user_id, body) VALUES (${id}, ${actor.userId}, ${body})
        ON CONFLICT (case_id) DO NOTHING RETURNING id`);
      requireCase(appeal, 'p1.conflict');
      return appeal;
    });
  }

  async review(
    actor: Actor,
    id: string,
    input: AppealDecision,
    effects: Effects,
  ) {
    return this.db.transaction(async (tx) => {
      const row = await this.find(tx, id);
      requireCase(
        row.status === 'closed' && row.outcome === 'violation',
        'p1.not_found',
      );
      await this.handling(tx, row, actor);
      const appeal = await this.reviewable(tx, row, actor);
      const rule = this.ruleTitle(row, input);
      const actions =
        await tx.execute<PreviousAction>(sql`SELECT id, actor_id, kind, duration_minutes
        FROM actions WHERE case_id = ${id} AND kind IN ('hide', 'remove', 'restore', 'warn', 'timeout', 'ban')
        ORDER BY created_at DESC, id DESC`);
      requireCase(
        actions.every((action) => action.actor_id !== actor.userId),
        'p1.forbidden',
      );
      const content = actions.find(
        ({ kind }) => kind === 'remove' || kind === 'restore',
      );
      const sanction = actions.find(
        ({ kind }) => kind === 'ban' || kind === 'timeout',
      );
      if (input.result === 'reduce' && input.durationMinutes !== undefined) {
        requireCase(
          sanction?.kind === 'timeout' &&
            sanction.duration_minutes &&
            input.durationMinutes < sanction.duration_minutes,
          'p1.invalid_request',
        );
      }
      if (input.result !== 'uphold') {
        requireCase(
          input.result === 'overturn' || sanction || content?.kind === 'remove',
          'p1.invalid_request',
        );
        if (content?.kind === 'remove' && input.durationMinutes === undefined) {
          await this.handlingScope(actor, row, visibilityPermission(row));
          await effects.apply(row, 'restore', appeal.id);
        }
        if (sanction) {
          await this.handlingScope(
            actor,
            row,
            sanction.kind === 'ban' ? 'BAN_MEMBERS' : 'TIMEOUT_MEMBERS',
          );
          await effects.reverse(
            row,
            sanction,
            appeal.id,
            input.durationMinutes,
          );
        }
      }
      await tx.execute(sql`UPDATE appeals SET reviewer_id = ${actor.userId},
        result = ${input.result}, decided_at = clock_timestamp() WHERE id = ${appeal.id}`);
      await tx.execute(
        sql`UPDATE cases SET assignee_id = NULL, claimed_until = NULL WHERE id = ${id}`,
      );
      await tx.execute(sql`INSERT INTO actions
        (id, case_id, actor_id, kind, rule, reason, duration_minutes, rule_id)
        VALUES (${appeal.id}, ${id}, ${actor.userId}, ${'appeal.' + input.result},
          ${rule}, ${input.note ?? input.reason ?? ''}, ${input.durationMinutes ?? null}, ${input.ruleId ?? null})`);
      await audit(tx, id, actor.userId, `appeal.${input.result}`);
      await enqueue(
        tx,
        activityEvent(randomUUID(), moderationActivitySubject, {
          id: appeal.id,
        }),
      );
      return { id: appeal.id };
    });
  }
}
