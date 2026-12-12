'use client';

import {
  MaskHappyIcon,
  PencilSimpleLineIcon,
  StarIcon,
} from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { campusClient } from '@/features/auth';
import type {
  TeacherDetail as Detail,
  TeacherReview,
} from '@/shared/api/campus-client';
import { relativeTime, fullTime } from '@/shared/lib/time';
import { Button, EmptyState, Skeleton } from '@/shared/ui';
import { criterionLabel, formatScore } from './format';
import { Stars } from './stars';
import { initials, teachersKey } from './teacher-list';
import { SaveToList } from './save-to-list';
import { TeacherReviewSheet } from './teacher-review-sheet';
import { BackBar, CampusError, SchoolGate } from './use-school';

export const teacherKey = (schoolId: string, id: string) =>
  [...teachersKey(schoolId), 'detail', id] as const;

export function TeacherDetail({ id }: { id: string }) {
  return (
    <main className="page" aria-labelledby="teacher-title">
      <BackBar title="Thầy cô" titleId="teacher-title" fallback="/teachers" />
      <SchoolGate>
        {(schoolId) => <Teacher schoolId={schoolId} id={id} />}
      </SchoolGate>
    </main>
  );
}

function Teacher({ schoolId, id }: { schoolId: string; id: string }) {
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: teacherKey(schoolId, id),
    queryFn: ({ signal }) =>
      campusClient.teacher(schoolId, id, undefined, signal),
  });

  if (query.isPending)
    return (
      <div className="row-list" aria-busy="true">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  if (query.isError)
    return (
      <CampusError
        error={query.error}
        onRetry={() => void query.refetch()}
        missing="Không tìm thấy thầy cô này"
      />
    );

  const teacher = query.data;
  const others = teacher.reviews.filter(
    (r) => r.id !== teacher.myReview?.id && !r.mine,
  );
  return (
    <>
      <section className="detail-card" aria-label="Tổng quan">
        <div className="detail-head">
          <span className="item-avatar is-large" aria-hidden="true">
            {initials(teacher.name)}
          </span>
          <div className="detail-title">
            <h2 className="detail-name">{teacher.name}</h2>
            <p className="page-hint">{teacher.subject}</p>
          </div>
          <SaveToList
            schoolId={schoolId}
            draft={{ type: 'teacher', targetId: teacher.id }}
          />
        </div>
        <div className="score-big">
          <strong>{formatScore(teacher.rating)}</strong>
          <span>
            <Stars value={teacher.rating} max={teacher.scoreMax} />
            <span className="page-hint">
              {teacher.reviewCount === 0
                ? 'Chưa có đánh giá'
                : teacher.reviewCount + ' đánh giá'}
            </span>
          </span>
        </div>
        {teacher.reviewCount > 0 && <CriteriaBars teacher={teacher} />}
        <Button
          icon={
            teacher.myReview ? (
              <PencilSimpleLineIcon size={18} aria-hidden="true" />
            ) : (
              <StarIcon size={18} aria-hidden="true" />
            )
          }
          onClick={() => setOpen(true)}
        >
          {teacher.myReview ? 'Sửa đánh giá của bạn' : 'Viết đánh giá'}
        </Button>
      </section>

      {teacher.myReview && (
        <>
          <h2 className="section-title">Đánh giá của bạn</h2>
          <ReviewCard
            review={teacher.myReview}
            criteria={teacher.criteria}
            mine
          />
        </>
      )}

      <h2 className="section-title">Học sinh nói gì</h2>
      {others.length === 0 ? (
        <EmptyState
          title="Chưa có đánh giá nào"
          description="Bạn có thể là người đầu tiên. Đánh giá ẩn danh không hiện tên bạn với ai."
        />
      ) : (
        <ul className="row-list">
          {others.map((review) => (
            <li key={review.id}>
              <ReviewCard review={review} criteria={teacher.criteria} />
            </li>
          ))}
        </ul>
      )}

      <TeacherReviewSheet
        open={open}
        onOpenChange={setOpen}
        schoolId={schoolId}
        teacher={teacher}
      />
    </>
  );
}

function CriteriaBars({ teacher }: { teacher: Detail }) {
  const span = teacher.scoreMax - teacher.scoreMin || 1;
  return (
    <dl className="criteria">
      {teacher.criteria.map((key) => {
        const value = teacher.averages[key] ?? null;
        const ratio = value === null ? 0 : (value - teacher.scoreMin) / span;
        return (
          <div key={key} className="criterion">
            <dt>{criterionLabel(key)}</dt>
            <dd>
              <span
                className="criterion-bar"
                style={{ '--value': ratio } as React.CSSProperties}
                aria-hidden="true"
              />
              <span>{formatScore(value)}</span>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function ReviewCard({
  review,
  criteria,
  mine = false,
}: {
  review: TeacherReview;
  criteria: string[];
  mine?: boolean;
}) {
  const pending = new Date(review.publishedAt).getTime() > Date.now();
  return (
    <article className="review-card">
      <header className="review-head">
        <span className="review-who">
          {review.anonymous && <MaskHappyIcon size={16} aria-hidden="true" />}
          {mine
            ? 'Bạn'
            : review.anonymous
              ? 'Ẩn danh'
              : (review.reviewerDisplayName ?? 'Học sinh trong trường')}
          {mine && review.anonymous && ' · ẩn danh'}
        </span>
        <time
          dateTime={review.publishedAt}
          title={fullTime(review.publishedAt)}
        >
          {pending ? 'Sắp hiện' : relativeTime(review.publishedAt)}
        </time>
      </header>
      <ul className="review-scores" aria-label="Điểm theo tiêu chí">
        {criteria.map((key) => (
          <li key={key}>
            {criterionLabel(key)} <strong>{review.scores[key] ?? '–'}</strong>
          </li>
        ))}
      </ul>
      <p className="review-body">{review.body}</p>
    </article>
  );
}
