'use client';

import {
  CalendarBlankIcon,
  CaretRightIcon,
  ClockIcon,
  GridFourIcon,
} from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { campusClient } from '@/features/auth';
import type { ClassTimetable, Lesson } from '@/shared/api/campus-client';
import { P1Error } from '@/shared/api/p1-client';
import { cn, EmptyState, Skeleton } from '@/shared/ui';
import { BackBar, CampusError, SchoolGate, useSchoolId } from './use-school';

const dayNames = ['', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const dayLongNames = [
  '',
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
  'Chủ nhật',
];
/** Cửa sổ đếm ngược của vòng tiến độ: một tiết học. */
const ringMinutes = 45;

export const timetableKey = (schoolId: string) =>
  ['campus', schoolId, 'timetable', 'me'] as const;

const isoDay = (date: Date) => ((date.getDay() + 6) % 7) + 1;
const clock = (date: Date) =>
  String(date.getHours()).padStart(2, '0') +
  ':' +
  String(date.getMinutes()).padStart(2, '0');

/** Giờ hiện tại, cập nhật mỗi phút để đếm ngược không cần tải lại. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

function useMyTimetable(schoolId: string | null) {
  return useQuery({
    queryKey: timetableKey(schoolId ?? ''),
    queryFn: ({ signal }) =>
      campusClient.myTimetable(schoolId!, undefined, signal),
    enabled: schoolId !== null,
    staleTime: 10 * 60_000,
    // 404: trường chưa mở lịch học, không cần thử lại.
    retry: (count, error) =>
      !(error instanceof P1Error && error.status === 404) && count < 2,
  });
}

type Upcoming = {
  lesson: Lesson;
  /** Đang trong giờ học của tiết này. */
  now: boolean;
  /** Số phút tới lúc vào tiết; 0 khi đang học. */
  minutes: number;
  /** Ngày của tiết khi không phải hôm nay. */
  later: string | null;
};

function upcoming(item: ClassTimetable, now: Date): Upcoming | null {
  const time = clock(now);
  const current = item.today.find(
    (lesson) => lesson.start <= time && time < lesson.end,
  );
  if (current) return { lesson: current, now: true, minutes: 0, later: null };
  if (!item.next) return null;
  const start = new Date(item.next.date + 'T' + item.next.lesson.start);
  const minutes = Math.max(
    0,
    Math.round((start.getTime() - now.getTime()) / 60_000),
  );
  const sameDay = start.toDateString() === now.toDateString();
  return {
    lesson: item.next.lesson,
    now: false,
    minutes,
    later: sameDay ? null : dayLongNames[isoDay(start)]!,
  };
}

function countdown(next: Upcoming) {
  if (next.now) return 'Đang học';
  if (next.later) return next.later;
  if (next.minutes < 60) return 'Còn ' + next.minutes + ' phút';
  return 'Còn ' + Math.floor(next.minutes / 60) + ' giờ';
}

function ringProgress(next: Upcoming) {
  if (next.now || next.later) return 1;
  return Math.max(0, Math.min(1, 1 - next.minutes / ringMinutes));
}

/**
 * Thẻ "tiết tiếp theo" ở đầu bảng tin (`.nextbar` của bản mẫu). Ẩn hẳn khi trường
 * chưa mở lịch học (404), khi người xem chưa vào lớp nào, hoặc hết tiết trong tuần.
 */
export function NextLessonBar() {
  const { schoolId } = useSchoolId();
  const timetable = useMyTimetable(schoolId);
  const now = useNow();
  const item = timetable.data?.items[0];
  const next = item ? upcoming(item, now) : null;
  if (!item || !next) return null;
  const short =
    next.now || next.later
      ? dayNames[next.lesson.day]
      : next.minutes < 100
        ? next.minutes + '′'
        : Math.floor(next.minutes / 60) + 'h';
  return (
    <Link href="/timetable" className="next-lesson">
      <span
        className="next-lesson-ring"
        style={{ '--p': ringProgress(next) } as CSSProperties}
        aria-hidden="true"
      >
        <b>{short}</b>
      </span>
      <span className="next-lesson-text">
        <strong>
          Tiết {next.lesson.period} · {next.lesson.subject}
        </strong>
        <span>
          {countdown(next)} · {next.lesson.start}
          {next.lesson.room ? ' · ' + next.lesson.room : ''} · Lớp {item.name}
        </span>
      </span>
      <CaretRightIcon size={20} aria-hidden="true" />
    </Link>
  );
}

/** Trang lịch học: tiết sắp tới, lịch theo ngày và bảng cả tuần (Plan 2 §8.7). */
export function TimetableView() {
  return (
    <main className="page" aria-labelledby="timetable-title">
      <BackBar
        title="Thời khoá biểu"
        titleId="timetable-title"
        fallback="/explore"
      />
      <SchoolGate>{(schoolId) => <Timetable schoolId={schoolId} />}</SchoolGate>
    </main>
  );
}

function Timetable({ schoolId }: { schoolId: string }) {
  const timetable = useMyTimetable(schoolId);
  const now = useNow();
  const [classIndex, setClassIndex] = useState(0);
  const [day, setDay] = useState(() => Math.min(isoDay(new Date()), 6));

  if (timetable.isPending)
    return (
      <div className="timetable">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  if (timetable.isError)
    return (
      <CampusError
        error={timetable.error}
        onRetry={() => void timetable.refetch()}
        missing="Lịch học chưa mở"
      />
    );
  const items = timetable.data.items;
  if (items.length === 0)
    return (
      <EmptyState
        title="Bạn chưa vào lớp nào"
        description="Lịch học hiện theo lớp. Khi ban quản lý trường thêm bạn vào lớp, lịch sẽ hiện ở đây."
      />
    );
  const item = items[Math.min(classIndex, items.length - 1)]!;
  const lessons = item.version?.lessons ?? [];
  if (lessons.length === 0)
    return (
      <EmptyState
        title={'Lớp ' + item.name + ' chưa có lịch học'}
        description="Lịch sẽ hiện khi lớp gửi thời khoá biểu và được duyệt."
      />
    );
  const days = [...new Set([1, 2, 3, 4, 5, 6, ...lessons.map((l) => l.day)])]
    .filter((value) => value !== 7 || lessons.some((l) => l.day === 7))
    .sort((a, b) => a - b);
  const periods = [...new Set(lessons.map((l) => l.period))].sort(
    (a, b) => a - b,
  );
  const today = isoDay(now);
  const time = clock(now);
  const next = upcoming(item, now);
  const lessonAt = (d: number, p: number) =>
    lessons.find((l) => l.day === d && l.period === p);

  return (
    <div className="timetable">
      {items.length > 1 && (
        <div className="chip-list" role="radiogroup" aria-label="Lớp">
          {items.map((entry, index) => (
            <button
              key={entry.classId}
              type="button"
              role="radio"
              className="chip"
              aria-checked={index === classIndex}
              onClick={() => setClassIndex(index)}
            >
              {entry.name}
            </button>
          ))}
        </div>
      )}

      {next && (
        <section className="now-card" aria-label="Tiết tiếp theo">
          <div>
            <p className="now-card-kicker">
              <ClockIcon size={15} aria-hidden="true" />
              {next.now ? 'Đang học' : 'Tiết tiếp theo'} · {next.lesson.start}
            </p>
            <h2>{next.lesson.subject}</h2>
            <p>
              Tiết {next.lesson.period}
              {next.lesson.room ? ' · ' + next.lesson.room : ''}
            </p>
            <p className="now-card-muted">Lớp {item.name}</p>
          </div>
          <div
            className="now-card-count"
            style={{ '--p': ringProgress(next) } as CSSProperties}
            aria-hidden="true"
          >
            <svg viewBox="0 0 120 120">
              <circle cx="60" cy="60" r="52" />
              <circle className="is-progress" cx="60" cy="60" r="52" />
            </svg>
            <b>
              {next.now
                ? 'Đang'
                : next.later
                  ? dayNames[next.lesson.day]
                  : next.minutes < 100
                    ? next.minutes
                    : Math.floor(next.minutes / 60)}
              <small>
                {next.now
                  ? 'học'
                  : next.later
                    ? next.lesson.start
                    : next.minutes < 100
                      ? 'phút'
                      : 'giờ'}
              </small>
            </b>
          </div>
        </section>
      )}

      <div className="day-tabs" role="tablist" aria-label="Ngày trong tuần">
        {days.map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={value === day}
            onClick={() => setDay(value)}
          >
            {dayNames[value]}
            {value === today && <i aria-label="Hôm nay" />}
          </button>
        ))}
      </div>

      <ol className="periods" aria-label={dayLongNames[day]}>
        {periods.map((period) => {
          const lesson = lessonAt(day, period);
          const state =
            day !== today || !lesson
              ? ''
              : lesson.end <= time
                ? 'done'
                : lesson.start <= time
                  ? 'now'
                  : next &&
                      !next.now &&
                      !next.later &&
                      next.lesson.period === lesson.period
                    ? 'next'
                    : '';
          return (
            <li
              key={period}
              className={cn('period', state && 'is-' + state)}
              data-empty={lesson ? undefined : ''}
            >
              <span className="period-time">
                <b>Tiết {period}</b>
                {lesson && <em>{lesson.start}</em>}
              </span>
              <span className="period-dot" aria-hidden="true" />
              <div className="period-card">
                <b>{lesson?.subject ?? 'Nghỉ'}</b>
                {lesson && (
                  <em>
                    {state === 'now'
                      ? 'Đang học · '
                      : state === 'next'
                        ? 'Tiếp theo · '
                        : ''}
                    {lesson.room ?? lesson.start + '–' + lesson.end}
                  </em>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      <details className="week">
        <summary>
          <GridFourIcon size={18} aria-hidden="true" />
          Xem cả tuần
        </summary>
        <div className="week-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr-only">Tiết</span>
                </th>
                {days.map((value) => (
                  <th
                    key={value}
                    scope="col"
                    className={value === today ? 'is-today' : undefined}
                  >
                    {dayNames[value]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {periods.map((period) => (
                <tr key={period}>
                  <th scope="row">{period}</th>
                  {days.map((value) => (
                    <td
                      key={value}
                      className={value === today ? 'is-today' : undefined}
                    >
                      {lessonAt(value, period)?.subject ?? ''}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <p className="timetable-note">
        <CalendarBlankIcon size={16} aria-hidden="true" />
        Áp dụng từ {item.version!.effectiveFrom.split('-').reverse().join('/')}.
        Lịch sai thì báo ban cán sự lớp để gửi bản mới.
      </p>
    </div>
  );
}
