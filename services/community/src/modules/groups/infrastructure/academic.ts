import {
  academicRegistration,
  academicState,
  settingsRegistry,
  studentGrade,
} from '@ltt/contracts';
import type { SettingKey, SettingValue } from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import type { z } from 'zod';
import { GroupFailure } from '../application/group-failure.js';
import { lockSignupSchoolUser } from './signup-school-lock.js';

type Choice = z.infer<typeof academicRegistration>;
export type AcademicSettings = <K extends SettingKey>(
  key: K,
  context?: { school: string },
) => SettingValue<K>;
export const defaultAcademicSettings: AcademicSettings = (key) =>
  settingsRegistry[key].default as never;

export function cohortFor(
  grade: number,
  date: Date,
  boundary: { month: number; day: number },
  baseYear: number,
  finalGrade: number,
) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (name: string) =>
    Number(parts.find((value) => value.type === name)?.value);
  const year =
    part('year') -
    Number(
      part('month') < boundary.month ||
        (part('month') === boundary.month && part('day') < boundary.day),
    );
  return 'K' + (year + finalGrade - grade + 1 - baseYear);
}

export function classGrade(
  name: string,
  prefixes: SettingValue<'community.academic.gradePrefixes'>,
) {
  const matches = Object.entries(prefixes).filter(([, values]) =>
    values.some((prefix) => name.startsWith(prefix)),
  );
  return matches.length === 1
    ? studentGrade.parse(Number(matches[0]![0]))
    : null;
}

export class Academics {
  private readonly db: ServiceDatabase;
  private readonly get: AcademicSettings;
  constructor(
    db: ServiceDatabase,
    get: AcademicSettings = defaultAcademicSettings,
  ) {
    this.db = db;
    this.get = get;
  }

  async read(user: string) {
    const [row] = await this.db.execute<z.infer<typeof academicState>>(sql`
      SELECT s.grade, s.cohort, CASE WHEN c.id IS NOT NULL AND m.status = 'active'
        AND school.status = 'active' AND sm.status = 'active'
        THEN jsonb_build_object('id', c.id, 'name', c.name) ELSE NULL END AS class
      FROM student_profiles s
      LEFT JOIN groups c ON c.id = s.class_id AND c.type = 'class' AND c.status = 'active' AND c.school_id = s.school_id
      LEFT JOIN memberships m ON m.group_id = c.id AND m.user_id = s.user_id
      LEFT JOIN groups school ON school.id = s.school_id
      LEFT JOIN memberships sm ON sm.group_id = school.id AND sm.user_id = s.user_id
      WHERE s.user_id = ${user}
        AND NOT EXISTS (SELECT 1 FROM erased_signup_users WHERE user_id = ${user})`);
    return academicState.parse(
      row ?? { grade: null, cohort: null, class: null },
    );
  }

  async classes(school: string, cursor?: string) {
    const limit = this.get('community.academic.classListLimit', { school });
    const rows = await this.db.execute<{ id: string; name: string }>(sql`
      SELECT c.id, c.name FROM groups c JOIN groups s ON s.id = c.school_id
      WHERE s.id = ${school} AND s.type = 'school' AND s.status = 'active'
        AND c.type = 'class' AND c.status = 'active' AND (${cursor ?? null}::uuid IS NULL OR c.id > ${cursor ?? null})
      ORDER BY c.id LIMIT ${limit + 1}`);
    return {
      items: rows.slice(0, limit).map((row) => ({
        ...row,
        grade: classGrade(
          row.name,
          this.get('community.academic.gradePrefixes', { school }),
        ),
      })),
      nextCursor: rows.length > limit ? rows[limit - 1]!.id : null,
    };
  }

  async remember(tx: DbSession, user: string, selection: Choice) {
    if (selection.classId && selection.className)
      throw new GroupFailure('p1.invalid_request');
    await lockSignupSchoolUser(tx, user);
    await tx.execute(sql`INSERT INTO student_profiles(user_id, selection)
      SELECT ${user}, ${JSON.stringify(selection)}::jsonb
      WHERE NOT EXISTS (SELECT 1 FROM erased_signup_users WHERE user_id = ${user})
      ON CONFLICT (user_id) DO NOTHING`);
    await this.sync(tx, user);
  }

  async change(
    user: string,
    school: string,
    value: Omit<Choice, 'schoolName'>,
  ) {
    const pendingClassId = await this.db.transaction(async (tx) => {
      await lockSignupSchoolUser(tx, user);
      const [member] = await tx.execute<{
        name: string;
      }>(sql`SELECT g.name FROM memberships m JOIN groups g ON g.id = m.group_id
        WHERE m.user_id = ${user} AND g.id = ${school} AND g.type = 'school' AND g.status = 'active'
          AND m.status = 'active' AND (m.timeout_until IS NULL OR m.timeout_until <= clock_timestamp())
          AND NOT EXISTS (SELECT 1 FROM erased_signup_users WHERE user_id = ${user})
          AND NOT EXISTS (SELECT 1 FROM accounts WHERE user_id = ${user} AND status <> 'active')`);
      if (!member) throw new GroupFailure('p1.forbidden');
      await tx.execute(sql`INSERT INTO student_profiles(user_id, school_id, selection)
        VALUES (${user}, ${school}, ${JSON.stringify({ ...value, schoolName: member.name })}::jsonb)
        ON CONFLICT (user_id) DO UPDATE SET selection = excluded.selection,
          cohort = CASE WHEN student_profiles.school_id IS DISTINCT FROM excluded.school_id THEN NULL ELSE student_profiles.cohort END,
          school_id = excluded.school_id`);
      return this.sync(tx, user, undefined, true);
    });
    return { ...(await this.read(user)), pendingClassId };
  }

  async sync(
    tx: DbSession,
    user: string,
    joinedGroup?: string,
    strict = false,
  ): Promise<string | null> {
    await lockSignupSchoolUser(tx, user);
    const [row] = await tx.execute<{
      selection: unknown;
      grade: number | null;
      cohort: string | null;
      classId: string | null;
      schoolId: string | null;
    }>(sql`
      SELECT selection, grade, cohort, class_id AS "classId", school_id AS "schoolId"
      FROM student_profiles WHERE user_id = ${user} FOR UPDATE`);
    if (!row) return null;
    const choice = academicRegistration.parse(row.selection);
    const [school] = await tx.execute<{
      id: string;
    }>(sql`SELECT g.id FROM memberships m JOIN groups g ON g.id = m.group_id
      WHERE m.user_id = ${user} AND m.status = 'active' AND g.type = 'school' AND g.status = 'active'
        AND (m.timeout_until IS NULL OR m.timeout_until <= clock_timestamp())
        AND (g.id = ${row.schoolId} OR (${row.schoolId}::uuid IS NULL AND (
          g.id = (SELECT school_id FROM groups WHERE id = ${choice.classId ?? null} AND type = 'class')
          OR (${choice.classId ?? null}::uuid IS NULL AND lower(trim(g.name)) = lower(trim(${choice.schoolName}))))))
        AND NOT EXISTS (SELECT 1 FROM erased_signup_users WHERE user_id = ${user})
        AND NOT EXISTS (SELECT 1 FROM accounts WHERE user_id = ${user} AND status <> 'active')
      ORDER BY (g.id = ${row.schoolId}) DESC NULLS LAST, g.id LIMIT 1`);
    const scope = school ? { school: school.id } : undefined;
    const candidates =
      school && (choice.classId || choice.className)
        ? await tx.execute<{
            id: string;
            name: string;
            joinPolicy: string;
            memberStatus: string | null;
          }>(sql`
          SELECT g.id, g.name, g.join_policy AS "joinPolicy", m.status AS "memberStatus"
          FROM groups g LEFT JOIN memberships m ON m.group_id = g.id AND m.user_id = ${user}
          WHERE g.school_id = ${school.id} AND g.type = 'class' AND g.status = 'active'
            AND (g.id = ${choice.classId ?? null} OR (${choice.classId ?? null}::uuid IS NULL AND lower(trim(g.name)) = lower(trim(${choice.className ?? ''}))))
          ORDER BY g.id LIMIT 2`)
        : [];
    const candidate = candidates.length === 1 ? candidates[0] : undefined;
    if (
      joinedGroup &&
      joinedGroup !== school?.id &&
      joinedGroup !== candidate?.id
    )
      return null;
    let grade =
      choice.grade ??
      (candidate
        ? classGrade(
            candidate.name,
            this.get('community.academic.gradePrefixes', scope),
          )
        : null);
    const valid =
      candidate &&
      candidate.memberStatus !== 'banned' &&
      (grade === null ||
        classGrade(
          candidate.name,
          this.get('community.academic.gradePrefixes', scope),
        ) === grade);
    if (strict && !valid) throw new GroupFailure('p1.invalid_request');
    if (
      valid &&
      candidate.memberStatus !== 'active' &&
      joinedGroup !== candidate.id
    ) {
      const rejectionLimit = this.get('community.join.rejectionLimit');
      const rejected = await tx.execute(sql`SELECT id FROM join_requests
        WHERE group_id = ${candidate.id} AND user_id = ${user} AND status = 'rejected'
          AND decided_at > statement_timestamp() - (${this.get('community.join.cooldownDays')}::integer * interval '1 day')
        LIMIT ${rejectionLimit}`);
      if (rejected.length >= rejectionLimit) {
        if (strict) throw new GroupFailure('p1.conflict');
        return null;
      }
    }
    if (!valid && candidate) grade = choice.grade ?? null;
    const cohort = grade
      ? row.grade === grade && row.cohort && row.schoolId === school?.id
        ? row.cohort
        : cohortFor(
            grade,
            new Date(),
            this.get('community.academic.yearStart', scope),
            this.get('community.academic.cohortBaseYear', scope),
            this.get('community.academic.graduatingGrade', scope),
          )
      : null;
    const joins =
      valid &&
      school &&
      (candidate.memberStatus === 'active' ||
        joinedGroup === candidate.id ||
        (candidate.joinPolicy === 'open' &&
          this.get('community.academic.joinPolicy', scope) === 'automatic'));
    await tx.execute(sql`UPDATE student_profiles SET grade = ${joins || !row.classId ? grade : row.grade}, cohort = ${joins || !row.classId ? cohort : row.cohort},
      school_id = coalesce(${school?.id ?? null}::uuid, school_id) WHERE user_id = ${user}`);
    if (!valid || !school) return null;
    await tx.execute(sql`UPDATE join_requests SET status = 'cancelled', decided_at = clock_timestamp()
      WHERE user_id = ${user} AND status = 'pending' AND (group_id <> ${candidate.id} OR ${Boolean(joins && joinedGroup !== candidate.id)})
        AND group_id IN (SELECT id FROM groups WHERE type = 'class' AND school_id = ${school.id})`);
    if (joins) {
      if (row.classId && row.classId !== candidate.id)
        await tx.execute(sql`DELETE FROM memberships WHERE user_id = ${user} AND group_id = ${row.classId}
          AND NOT EXISTS (SELECT 1 FROM groups WHERE id = ${row.classId} AND owner_user_id = ${user})`);
      await tx.execute(
        sql`INSERT INTO memberships(group_id, user_id) VALUES (${candidate.id}, ${user}) ON CONFLICT DO NOTHING`,
      );
      await tx.execute(
        sql`UPDATE student_profiles SET class_id = ${candidate.id} WHERE user_id = ${user}`,
      );
      return null;
    }
    if (candidate.joinPolicy === 'invite_only') {
      if (strict) throw new GroupFailure('p1.forbidden');
      return null;
    }
    await tx.execute(sql`INSERT INTO join_requests(group_id, user_id) VALUES (${candidate.id}, ${user})
      ON CONFLICT (group_id, user_id) WHERE status = 'pending' DO NOTHING`);
    return candidate.id;
  }
}
