import { randomUUID } from 'node:crypto';
import { timetableLesson, timetableSubject } from '@ltt/contracts';
import type { timetableTemplate } from '@ltt/contracts';
import { enqueue, sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import type { z } from 'zod';
import { requireCampus } from '../application/failure.js';

type Lesson = z.infer<typeof timetableLesson>;
type Template = z.infer<typeof timetableTemplate>;
type Draft = { effectiveFrom: string; lessons: Lesson[] };
type Contribution = Draft & {
  id: string;
  classId: string;
  status: 'pending' | 'approved' | 'rejected';
  hasOriginal: boolean;
};
type Version = Draft & { id: string; classId: string };

export function checkedLessons(
  lessons: Lesson[],
  maximum: number,
  length: number,
) {
  requireCampus(
    lessons.length > 0 && lessons.length <= maximum,
    'p1.invalid_request',
  );
  const ordered = [...lessons].sort(
    (a, b) => a.day - b.day || a.start.localeCompare(b.start),
  );
  const periods = new Set<string>();
  for (const [index, lesson] of ordered.entries()) {
    const previous = ordered[index - 1];
    const key = `${lesson.day}:${lesson.period}`;
    requireCampus(
      !periods.has(key) &&
        lesson.start < lesson.end &&
        lesson.subject.length <= length &&
        (lesson.room?.length ?? 0) <= length &&
        (previous?.day !== lesson.day || previous.end <= lesson.start),
      'p1.invalid_request',
    );
    periods.add(key);
  }
  return ordered;
}

export function readTimetableCsv(
  raw: string,
  separator: string,
  template: Template,
  bytes: number,
  rows: number,
  length: number,
) {
  requireCampus(
    Buffer.byteLength(raw) <= bytes && !/\u0000/u.test(raw),
    'p1.invalid_request',
  );
  const input = raw.replace(/^\uFEFF/u, '');
  const table: string[][] = [];
  let line: string[] = [],
    field = '',
    quoted = false,
    closed = false;
  const pushField = () => {
    line.push(field.trim());
    field = '';
    closed = false;
  };
  const pushLine = () => {
    pushField();
    if (line.some(Boolean)) table.push(line);
    line = [];
    requireCampus(table.length <= rows + 1, 'p1.invalid_request');
  };
  for (let i = 0; i < input.length; i++) {
    const char = input[i]!;
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
        closed = true;
      } else field += char;
    } else if (char === separator) pushField();
    else if (char === '\n' || char === '\r') {
      pushLine();
      if (char === '\r' && input[i + 1] === '\n') i++;
    } else {
      requireCampus(!closed, 'p1.invalid_request');
      if (char === '"') {
        requireCampus(!field, 'p1.invalid_request');
        quoted = true;
      } else field += char;
    }
  }
  requireCampus(!quoted, 'p1.invalid_request');
  pushLine();
  return readTimetableRows(table, template, rows, length);
}

export function readTimetableRows(
  table: string[][],
  template: Template,
  rows: number,
  length: number,
) {
  const [header, ...body] = table;
  const names = Object.values(template);
  requireCampus(
    header?.length === names.length &&
      names.every((name) => header.includes(name)),
    'p1.invalid_request',
  );
  const lessons = body.map((cells) => {
    requireCampus(cells.length === header.length, 'p1.invalid_request');
    const get = (name: string) => cells[header.indexOf(name)]!;
    const day = get(template.day),
      period = get(template.period);
    const subject = get(template.subject),
      room = get(template.room);
    requireCampus(
      /^\d+$/u.test(day) &&
        /^\d+$/u.test(period) &&
        !/^[=+@-]/u.test(subject) &&
        !/^[=+@-]/u.test(room),
      'p1.invalid_request',
    );
    const item = timetableLesson.safeParse({
      day: Number(day),
      period: Number(period),
      subject,
      start: get(template.start),
      end: get(template.end),
      room,
    });
    requireCampus(item.success, 'p1.invalid_request');
    return item.data;
  });
  return checkedLessons(lessons, rows, length);
}

const fields = sql`id, class_id AS "classId", effective_from::text AS "effectiveFrom", lessons,
  status, has_original AS "hasOriginal"`;
const version = sql`v.id, v.class_id AS "classId", v.effective_from::text AS "effectiveFrom", c.lessons`;
const weekDays = 7;
const nowInSchool = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Ho_Chi_Minh',
  dateStyle: 'short',
  timeStyle: 'short',
});
export function schoolClock() {
  const [date, time] = nowInSchool.format(new Date()).split(' ');
  return { date: date!, time: time! };
}
function dayOfWeek(date: Date) {
  return date.getUTCDay() || weekDays;
}

export function timetables(db: ServiceDatabase) {
  async function submit(
    tx: DbSession,
    school: string,
    classId: string,
    user: string,
    draft: Draft,
    original?: (id: string) => Promise<unknown>,
  ) {
    const id = randomUUID();
    if (original) await original(id);
    const [row] = await tx.execute<Contribution>(sql`
      INSERT INTO timetable_contributions(id,school_id,class_id,user_id,effective_from,lessons,has_original)
      VALUES (${id},${school},${classId},${user},${draft.effectiveFrom},${JSON.stringify(draft.lessons)}::jsonb,${Boolean(original)})
      RETURNING ${fields}`);
    return row;
  }
  async function decide(
    tx: DbSession,
    school: string,
    id: string,
    decision: 'approved' | 'rejected',
    recipients: string[],
  ) {
    const [row] =
      await tx.execute<Contribution>(sql`SELECT ${fields} FROM timetable_contributions
      WHERE school_id = ${school} AND id = ${id} FOR UPDATE`);
    requireCampus(row, 'p1.not_found');
    if (row.status === decision) return row;
    requireCampus(row.status === 'pending', 'p1.conflict');
    if (decision === 'approved') {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${row.classId}, 0))`,
      );
      await tx.execute(sql`UPDATE timetable_versions SET superseded = true
        WHERE school_id = ${school} AND class_id = ${row.classId} AND effective_from = ${row.effectiveFrom} AND NOT superseded`);
      await tx.execute(sql`INSERT INTO timetable_versions (id, school_id, class_id, effective_from)
        VALUES (${id}, ${school}, ${row.classId}, ${row.effectiveFrom})`);
      for (const recipientId of recipients)
        await enqueue(tx, {
          subject: timetableSubject,
          trace: {},
          envelope: {
            event_id: randomUUID(),
            entity_id: id,
            version: 1,
            occurred_at: new Date().toISOString(),
            payload: {
              recipientId,
              schoolId: school,
              classId: row.classId,
              versionId: id,
            },
          },
        });
    }
    await tx.execute(
      sql`UPDATE timetable_contributions SET status = ${decision} WHERE id = ${id}`,
    );
    return { ...row, status: decision };
  }
  async function read(
    school: string,
    classId: string,
    clock: { date: string; time: string },
  ) {
    const rows = await db.execute<Version>(sql`
      SELECT ${version} FROM timetable_versions v JOIN timetable_contributions c USING (id)
      WHERE v.school_id = ${school} AND v.class_id = ${classId} AND NOT v.superseded
        AND (v.effective_from > ${clock.date}::date AND v.effective_from <= ${clock.date}::date + ${weekDays}::int
          OR v.effective_from = (SELECT max(effective_from) FROM timetable_versions
            WHERE school_id = ${school} AND class_id = ${classId} AND NOT superseded AND effective_from <= ${clock.date}))
      ORDER BY v.effective_from DESC
    `);
    const current = rows.find((row) => row.effectiveFrom <= clock.date) ?? null;
    const date = new Date(clock.date + 'T00:00:00Z');
    const today =
      current?.lessons.filter((lesson) => lesson.day === dayOfWeek(date)) ?? [];
    for (
      let offset = 0;
      offset <= weekDays;
      offset++, date.setUTCDate(date.getUTCDate() + 1)
    ) {
      const when = date.toISOString().split('T')[0]!;
      const selected = rows.find((row) => row.effectiveFrom <= when);
      const next = selected?.lessons.find(
        (lesson) =>
          lesson.day === dayOfWeek(date) &&
          (offset > 0 || lesson.start >= clock.time),
      );
      if (next)
        return { version: current, today, next: { date: when, lesson: next } };
    }
    return { version: current, today, next: null };
  }
  const find = async (school: string, id: string) =>
    (
      await db.execute<Contribution>(sql`
    SELECT ${fields} FROM timetable_contributions WHERE school_id = ${school} AND id = ${id}`)
    )[0];
  const queue = (school: string, after: string | undefined, page: number) =>
    db.execute<Contribution>(sql`
    SELECT ${fields} FROM timetable_contributions WHERE school_id = ${school} AND status = 'pending'
      AND (${after ?? null}::uuid IS NULL OR id > ${after ?? null}) ORDER BY id LIMIT ${page}`);
  const history = (
    school: string,
    classId: string,
    before: string | undefined,
    page: number,
  ) =>
    db.execute<Version>(sql`
    SELECT ${version} FROM timetable_versions v JOIN timetable_contributions c USING (id)
    WHERE v.school_id = ${school} AND v.class_id = ${classId} AND NOT v.superseded
      AND (${before ?? null}::date IS NULL OR v.effective_from < ${before ?? null})
    ORDER BY v.effective_from DESC LIMIT ${page}`);
  return { submit, decide, read, find, queue, history };
}
