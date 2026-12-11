'use client';

import { MaskHappyIcon } from '@phosphor-icons/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import { toast } from 'sonner';
import { Drawer } from 'vaul';
import { campusClient } from '@/features/auth';
import type { TeacherDetail } from '@/shared/api/campus-client';
import { P1Error } from '@/shared/api/p1-client';
import { Button } from '@/shared/ui';
import { criterionLabel } from './format';
import { StarPicker } from './stars';
import { teachersKey } from './teacher-list';

/** Giới hạn mặc định của `campus.api.limits.text`; máy chủ vẫn là nơi kiểm thật. */
const maxBody = 2000;

export function TeacherReviewSheet({
  open,
  onOpenChange,
  schoolId,
  teacher,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  schoolId: string;
  teacher: TeacherDetail;
}) {
  const bodyId = useId();
  const queryClient = useQueryClient();
  const mine = teacher.myReview;
  const [scores, setScores] = useState<Record<string, number>>({});
  const [anonymous, setAnonymous] = useState(true);
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Mỗi lần mở sheet nạp lại bản đánh giá hiện có (nếu có).
  useEffect(() => {
    if (!open) return;
    setScores(mine?.scores ?? {});
    setAnonymous(mine?.anonymous ?? true);
    setBody(mine?.body ?? '');
    setError(null);
  }, [open, mine]);

  const missing = teacher.criteria.filter((key) => scores[key] === undefined);
  const submit = useMutation({
    mutationFn: () =>
      campusClient.reviewTeacher(schoolId, teacher.id, {
        anonymous,
        scores: Object.fromEntries(
          teacher.criteria.map((key) => [key, scores[key]!]),
        ),
        body: body.trim(),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: teachersKey(schoolId) });
      onOpenChange(false);
      toast.success(mine ? 'Đã cập nhật đánh giá' : 'Đã gửi đánh giá');
    },
    onError: (failure) =>
      setError(
        failure instanceof P1Error && failure.status === 403
          ? 'Tài khoản của bạn chưa được viết đánh giá ẩn danh ở trường này. Thử bỏ chọn ẩn danh.'
          : failure instanceof P1Error && failure.status === 400
            ? 'Đánh giá chưa hợp lệ. Kiểm tra lại điểm từng tiêu chí và nội dung.'
            : 'Chưa gửi được. Kiểm tra mạng rồi thử lại.',
      ),
  });

  return (
    <Drawer.Root
      open={open}
      onOpenChange={onOpenChange}
      repositionInputs={false}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="sheet-overlay" />
        <Drawer.Content className="sheet" aria-describedby={undefined}>
          <Drawer.Handle className="sheet-handle" />
          <Drawer.Title className="sheet-title">
            Đánh giá {teacher.name}
          </Drawer.Title>
          <form
            className="sheet-form"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (missing.length > 0) {
                setError(
                  'Chấm thêm: ' + missing.map(criterionLabel).join(', ') + '.',
                );
                return;
              }
              if (!body.trim()) {
                setError('Viết vài dòng để bạn khác hiểu vì sao bạn chấm vậy.');
                return;
              }
              setError(null);
              submit.mutate();
            }}
          >
            {teacher.criteria.map((key) => (
              <StarPicker
                key={key}
                label={criterionLabel(key)}
                value={scores[key] ?? null}
                min={teacher.scoreMin}
                max={teacher.scoreMax}
                onChange={(value) =>
                  setScores((current) => ({ ...current, [key]: value }))
                }
              />
            ))}
            <div className="field">
              <label htmlFor={bodyId} className="field-label">
                Nhận xét
              </label>
              <textarea
                id={bodyId}
                rows={4}
                maxLength={maxBody}
                className="field-textarea"
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder="Cách dạy, cách chấm, điều bạn mong thầy cô đổi. Nói về việc dạy, không nói về đời tư."
                aria-describedby={bodyId + '-note'}
              />
              <p id={bodyId + '-note'} className="field-note">
                {body.length}/{maxBody}
              </p>
            </div>
            {mine ? (
              <p className="page-hint">
                <MaskHappyIcon size={16} aria-hidden="true" />{' '}
                {mine.anonymous
                  ? 'Đánh giá này ẩn danh và giữ ẩn danh khi sửa.'
                  : 'Đánh giá này hiện là của học sinh trong trường và giữ nguyên khi sửa.'}
              </p>
            ) : (
              <label className="switch-row">
                <input
                  type="checkbox"
                  checked={anonymous}
                  onChange={(event) => setAnonymous(event.target.checked)}
                />
                Ẩn danh: tên bạn không hiện ở bất kỳ đâu trong đánh giá này.
              </label>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <Button type="submit" pending={submit.isPending}>
              {mine ? 'Lưu thay đổi' : 'Gửi đánh giá'}
            </Button>
          </form>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
