'use client';

import {
  CaretRightIcon,
  ChalkboardTeacherIcon,
  MagnifyingGlassIcon,
  XIcon,
} from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useId, useMemo, useState } from 'react';
import { campusClient } from '@/features/auth';
import type { Teacher } from '@/shared/api/campus-client';
import { EmptyState, Skeleton } from '@/shared/ui';
import { formatScore } from './format';
import { Stars } from './stars';
import { BackBar, CampusError, SchoolGate } from './use-school';

export const teachersKey = (schoolId: string) =>
  ['campus', schoolId, 'teachers'] as const;

/** Danh sách thầy cô: tìm theo tên hoặc môn, lọc nhanh theo môn (Plan 2 §8.7). */
export function TeacherList() {
  return (
    <main className="page" aria-labelledby="teachers-title">
      <BackBar title="Thầy cô" titleId="teachers-title" fallback="/explore" />
      <SchoolGate>{(schoolId) => <Teachers schoolId={schoolId} />}</SchoolGate>
    </main>
  );
}

function Teachers({ schoolId }: { schoolId: string }) {
  const inputId = useId();
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const [subject, setSubject] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setName(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);

  // Danh sách môn lấy từ toàn bộ giáo viên, không phụ thuộc ô tìm.
  const all = useQuery({
    queryKey: teachersKey(schoolId),
    queryFn: ({ signal }) => campusClient.teachers(schoolId, {}, signal),
    staleTime: 5 * 60_000,
  });
  const filtered = useQuery({
    queryKey: [...teachersKey(schoolId), name],
    queryFn: ({ signal }) => campusClient.teachers(schoolId, { name }, signal),
    enabled: name !== '',
    staleTime: 60_000,
  });
  const subjects = useMemo(
    () =>
      [...new Set((all.data ?? []).map((t) => t.subject))].sort((a, b) =>
        a.localeCompare(b, 'vi'),
      ),
    [all.data],
  );
  const source = name ? filtered : all;
  const list = (source.data ?? []).filter(
    (t) => subject === null || t.subject === subject,
  );

  return (
    <>
      <div className="search-box" role="search">
        <label htmlFor={inputId} className="sr-only">
          Tìm thầy cô hoặc môn
        </label>
        <MagnifyingGlassIcon size={20} aria-hidden="true" />
        <input
          id={inputId}
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Tìm thầy cô hoặc môn"
          autoComplete="off"
          enterKeyHint="search"
        />
        {text && (
          <button
            type="button"
            className="icon-control"
            aria-label="Xoá chữ tìm"
            onClick={() => setText('')}
          >
            <XIcon size={18} aria-hidden="true" />
          </button>
        )}
      </div>

      {subjects.length > 1 && (
        <div className="filter-row" role="group" aria-label="Lọc theo môn">
          <button
            type="button"
            className="chip"
            aria-pressed={subject === null}
            onClick={() => setSubject(null)}
          >
            Tất cả
          </button>
          {subjects.map((item) => (
            <button
              key={item}
              type="button"
              className="chip"
              aria-pressed={subject === item}
              onClick={() => setSubject(subject === item ? null : item)}
            >
              {item}
            </button>
          ))}
        </div>
      )}

      {source.isPending ? (
        <div className="row-list" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : source.isError ? (
        <CampusError
          error={source.error}
          onRetry={() => void source.refetch()}
          missing="Chưa có mục thầy cô"
        />
      ) : list.length === 0 ? (
        <EmptyState
          icon={<ChalkboardTeacherIcon size={28} aria-hidden="true" />}
          title={
            name ? 'Không thấy thầy cô khớp “' + name + '”' : 'Chưa có thầy cô'
          }
          description={
            name
              ? 'Thử tìm theo họ, tên hoặc tên môn.'
              : 'Ban quản lý trường sẽ nhập danh sách thầy cô.'
          }
        />
      ) : (
        <ul className="row-list">
          {list.map((teacher) => (
            <li key={teacher.id}>
              <TeacherRow teacher={teacher} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function initials(name: string) {
  return name
    .split(/\s+/u)
    .filter(Boolean)
    .slice(-2)
    .map((word) => word[0]!.toUpperCase())
    .join('');
}

function TeacherRow({ teacher }: { teacher: Teacher }) {
  return (
    <Link href={'/teachers/' + teacher.id} className="item-row">
      <span className="item-avatar" aria-hidden="true">
        {initials(teacher.name)}
      </span>
      <span className="item-text">
        <strong>{teacher.name}</strong>
        <span>
          {teacher.subject} ·{' '}
          {teacher.reviewCount === 0
            ? 'chưa có đánh giá'
            : teacher.reviewCount + ' đánh giá'}
        </span>
      </span>
      <span className="item-score">
        {teacher.rating !== null && <Stars value={teacher.rating} />}
        <strong>{formatScore(teacher.rating)}</strong>
      </span>
      <CaretRightIcon size={18} aria-hidden="true" />
    </Link>
  );
}
