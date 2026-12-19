'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button, Input } from '@/shared/ui';
import { ProgressLink } from '@/shared/ui/progress-link';
import { failureMessage } from '../model/messages';
import { passwordMinLength, registerFormSchema } from '../model/schemas';
import type {
  RegisterForm as RegisterValues,
  RegisterFormInput,
} from '../model/schemas';
import { authClient, p1Client } from '../model/session-runtime';
import { FormNotice } from './auth-shell';

// Cùng kiểu với ô nhập ở shared/ui/input.tsx để hai loại ô đứng cạnh nhau không lệch.
const labelClass = 'text-[length:var(--text-13)] font-medium text-fg';
const selectClass =
  'min-h-[52px] min-w-0 rounded-[16px] border-[1.5px] border-border bg-bg-elevated px-3 text-[length:var(--text-15)] text-fg focus:border-accent focus:shadow-[0_0_0_4px_color-mix(in_srgb,var(--color-accent)_16%,transparent)] focus:outline-none';
const noteClass = 'text-[length:var(--text-13)]';

type Option = { id: string; name: string; grade?: number | null };

/**
 * Danh sách trường mở đăng ký và lớp của trường đã chọn (Community A8, A2). Server
 * chưa có danh sách (404, lỗi mạng) thì trả null để form quay về ô nhập chữ.
 */
function useSignupChoices(schoolId: string) {
  const [schools, setSchools] = useState<Option[] | null>(null);
  const [classes, setClasses] = useState<Option[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    p1Client
      .signupSchools(controller.signal)
      .then(({ items }) => setSchools(items.length > 0 ? items : null))
      .catch(() => setSchools(null));
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!schoolId) return;
    const controller = new AbortController();
    p1Client
      .schoolClasses(schoolId, undefined, controller.signal)
      .then(({ items }) => setClasses(items))
      .catch(() => setClasses([]));
    return () => controller.abort();
  }, [schoolId]);
  return { schools, classes: schoolId ? classes : [] };
}

export function RegisterForm() {
  const fieldId = useId();
  const [schoolId, setSchoolId] = useState('');
  const choices = useSignupChoices(schoolId);
  const [notice, setNotice] = useState<string>();
  const [accepted, setAccepted] = useState(false);
  const [closed, setClosed] = useState(false);
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormInput, unknown, RegisterValues>({
    resolver: zodResolver(registerFormSchema),
  });

  const onSubmit = handleSubmit(async (values) => {
    setNotice(undefined);
    const result = await authClient.register(values);
    if (!result.ok) {
      if (result.failure.code === 'identity.registration_disabled') {
        setClosed(true);
        return;
      }
      setNotice(failureMessage(result.failure));
      return;
    }
    setAccepted(true);
  });

  if (closed) {
    return (
      <div className="flex flex-col gap-4">
        <FormNotice tone="error">
          {failureMessage({ code: 'identity.registration_disabled' })}
        </FormNotice>
        <Button asChild variant="secondary" className="w-full">
          <ProgressLink href="/login">Đã có tài khoản? Đăng nhập</ProgressLink>
        </Button>
      </div>
    );
  }

  if (accepted) {
    // Câu này đúng cho cả email mới lẫn email đã có tài khoản (chống dò tài khoản).
    return (
      <div className="flex flex-col gap-4">
        <FormNotice tone="success">
          Đã nhận đăng ký. Bạn đăng nhập bằng email và mật khẩu vừa nhập để tiếp
          tục.
        </FormNotice>
        <Button asChild className="w-full">
          <ProgressLink href="/login">Đăng nhập</ProgressLink>
        </Button>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
      {notice ? <FormNotice tone="error">{notice}</FormNotice> : null}
      <Input
        label="Email"
        type="email"
        autoComplete="email"
        inputMode="email"
        error={errors.email?.message}
        {...register('email')}
      />
      <Input
        label="Mật khẩu"
        type="password"
        autoComplete="new-password"
        hint={`Ít nhất ${passwordMinLength} ký tự.`}
        error={errors.password?.message}
        {...register('password')}
      />
      <Input
        label="Tên hiển thị"
        autoComplete="nickname"
        error={errors.displayName?.message}
        {...register('displayName')}
      />
      <Input
        label="Ngày sinh"
        type="date"
        autoComplete="bday"
        error={errors.birthDate?.message}
        {...register('birthDate')}
      />
      {choices.schools ? (
        <div className="flex flex-col gap-1">
          <label htmlFor={fieldId + '-school'} className={labelClass}>
            Trường
          </label>
          <select
            id={fieldId + '-school'}
            className={selectClass}
            value={schoolId}
            aria-invalid={errors.schoolName ? true : undefined}
            onChange={(event) => {
              const school = choices.schools?.find(
                (item) => item.id === event.target.value,
              );
              setSchoolId(event.target.value);
              setValue('classId', '');
              setValue('schoolName', school?.name ?? '', {
                shouldValidate: true,
              });
            }}
          >
            <option value="">Chọn trường</option>
            {choices.schools.map((school) => (
              <option key={school.id} value={school.id}>
                {school.name}
              </option>
            ))}
          </select>
          {errors.schoolName ? (
            <p className={noteClass + ' text-danger'}>
              {errors.schoolName.message}
            </p>
          ) : null}
        </div>
      ) : (
        <Input
          label="Trường"
          hint="Dùng để gợi ý nhóm cho bạn. Bạn vào trường bằng link mời hoặc khi được duyệt."
          autoComplete="organization"
          error={errors.schoolName?.message}
          {...register('schoolName')}
        />
      )}
      <fieldset className="grade-picker">
        <legend className={labelClass}>Khối (không bắt buộc)</legend>
        <div className="segmented">
          {(['10', '11', '12', ''] as const).map((value) => (
            <label key={value || 'none'}>
              <input
                type="radio"
                value={value}
                className="sr-only"
                {...register('grade', {
                  // Danh sách lớp lọc theo khối, nên đổi khối thì bỏ lớp đã chọn.
                  onChange: () => setValue('classId', ''),
                })}
              />
              <span>{value || 'Bỏ qua'}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {choices.schools ? (
        choices.classes.length > 0 && (
          <div className="flex flex-col gap-1">
            <label htmlFor={fieldId + '-class'} className={labelClass}>
              Lớp (không bắt buộc)
            </label>
            <select
              id={fieldId + '-class'}
              className={selectClass}
              {...register('classId')}
            >
              <option value="">Chưa chọn</option>
              {choices.classes
                .filter(
                  (item) =>
                    !watch('grade') || item.grade === Number(watch('grade')),
                )
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
            </select>
            <p className={noteClass + ' text-fg-muted'}>
              Lớp giúp hiện thời khoá biểu và nhóm lớp; ban cán sự lớp duyệt cho
              bạn vào.
            </p>
          </div>
        )
      ) : (
        <Input
          label="Lớp (không bắt buộc)"
          hint="Ví dụ 11A3. Lớp giúp hiện thời khoá biểu và nhóm lớp; ban cán sự lớp duyệt cho bạn vào."
          autoComplete="off"
          error={errors.className?.message}
          {...register('className')}
        />
      )}
      <Input
        label="Số điện thoại (không bắt buộc)"
        type="tel"
        autoComplete="tel"
        inputMode="tel"
        error={errors.phone?.message}
        {...register('phone')}
      />
      <Button type="submit" pending={isSubmitting} className="mt-2 w-full">
        Đăng ký
      </Button>
    </form>
  );
}
