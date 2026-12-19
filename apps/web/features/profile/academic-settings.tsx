'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { p1Client } from '@/features/auth';
import { P1Error } from '@/shared/api/p1-client';
import { Button, Skeleton } from '@/shared/ui';
import { useMyProfile } from './use-my-profile';

const academicKey = ['community', 'me', 'academic'] as const;

function failureText(cause: unknown) {
  if (cause instanceof P1Error) {
    if (cause.status === 400)
      return 'Lớp này không khớp với trường hoặc khối của bạn.';
    if (cause.status === 403)
      return 'Bạn chưa đổi lớp được. Có thể bạn chưa vào trường, hoặc lớp chỉ nhận theo lời mời.';
    if (cause.status === 409)
      return 'Bạn đổi lớp nhiều lần quá. Đợi vài ngày rồi thử lại.';
  }
  return 'Chưa lưu được. Thử lại sau ít phút.';
}

/**
 * Khối, khoá và lớp của mình (Community A2). Chọn lớp mới gửi yêu cầu vào lớp;
 * lớp hiện tại chỉ đổi khi ban cán sự lớp duyệt.
 */
export function AcademicSettings() {
  const client = useQueryClient();
  const profile = useMyProfile();
  const schoolId = profile.data?.schoolId ?? null;
  const selectId = useId();
  const academic = useQuery({
    queryKey: academicKey,
    queryFn: ({ signal }) => p1Client.myAcademic(signal),
    retry: false,
  });
  const classes = useQuery({
    queryKey: ['community', 'schools', schoolId, 'classes'],
    queryFn: ({ signal }) =>
      p1Client.schoolClasses(schoolId!, undefined, signal),
    enabled: schoolId !== null,
    staleTime: 10 * 60_000,
    retry: false,
  });
  const [choice, setChoice] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (classId: string) =>
      p1Client.changeAcademic({ schoolId: schoolId!, classId }),
    onSuccess: (result) => {
      setPending(result.pendingClassId ?? null);
      client.setQueryData(academicKey, result);
      void client.invalidateQueries({ queryKey: ['profile'] });
      toast(
        result.pendingClassId
          ? 'Đã gửi yêu cầu vào lớp. Ban cán sự lớp duyệt xong thì lớp mới hiện trên hồ sơ.'
          : 'Đã cập nhật lớp.',
      );
    },
    onError: (cause) => toast.error(failureText(cause)),
  });

  // Backend chưa có mục này (404) hoặc chưa có trường: không hiện phần lớp.
  if (academic.isError || schoolId === null) return null;
  if (academic.isPending || classes.isPending)
    return <Skeleton className="h-28 w-full" />;
  const current = academic.data;
  const list = classes.data?.items ?? [];
  const waiting = pending ?? current.pendingClassId ?? null;
  const waitingName = list.find((item) => item.id === waiting)?.name;
  const grades = [...new Set(list.map((item) => item.grade))].sort(
    (a, b) => (a ?? 99) - (b ?? 99),
  );

  return (
    <section className="settings-form" aria-labelledby={selectId + '-title'}>
      <h2 id={selectId + '-title'} className="section-title">
        Lớp của bạn
      </h2>
      <dl className="academic-summary">
        <div>
          <dt>Lớp</dt>
          <dd>{current.class?.name ?? 'Chưa có'}</dd>
        </div>
        <div>
          <dt>Khối</dt>
          <dd>{current.grade ?? '–'}</dd>
        </div>
        <div>
          <dt>Khoá</dt>
          <dd>{current.cohort ?? '–'}</dd>
        </div>
      </dl>
      {waitingName && (
        <p className="compose-hint">
          Đang chờ ban cán sự lớp {waitingName} duyệt.
        </p>
      )}
      {list.length > 0 && (
        <form
          className="field"
          onSubmit={(event) => {
            event.preventDefault();
            if (choice) save.mutate(choice);
          }}
        >
          <label htmlFor={selectId} className="field-label">
            Chọn lớp mới
          </label>
          <select
            id={selectId}
            className="field-input"
            value={choice}
            onChange={(event) => setChoice(event.target.value)}
          >
            <option value="">Chọn lớp</option>
            {grades.map((grade) => (
              <optgroup
                key={grade ?? 'other'}
                label={grade ? 'Khối ' + grade : 'Khác'}
              >
                {list
                  .filter((item) => item.grade === grade)
                  .map((item) => (
                    <option
                      key={item.id}
                      value={item.id}
                      disabled={item.id === current.class?.id}
                    >
                      {item.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
          <Button
            type="submit"
            variant="secondary"
            pending={save.isPending}
            disabled={!choice}
          >
            Gửi yêu cầu vào lớp
          </Button>
        </form>
      )}
    </section>
  );
}
