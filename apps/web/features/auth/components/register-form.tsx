'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button, Input } from '@/shared/ui';
import { ProgressLink } from '@/shared/ui/progress-link';
import { failureMessage } from '../model/messages';
import { passwordMinLength, registerFormSchema } from '../model/schemas';
import type {
  RegisterForm as RegisterValues,
  RegisterFormInput,
} from '../model/schemas';
import { authClient } from '../model/session-runtime';
import { FormNotice } from './auth-shell';

export function RegisterForm() {
  const [notice, setNotice] = useState<string>();
  const [accepted, setAccepted] = useState(false);
  const [closed, setClosed] = useState(false);
  const {
    register,
    handleSubmit,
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
      <Input
        label="Trường"
        hint="Dùng để gợi ý nhóm cho bạn. Bạn vào trường bằng link mời hoặc khi được duyệt."
        autoComplete="organization"
        error={errors.schoolName?.message}
        {...register('schoolName')}
      />
      <fieldset className="grade-picker">
        <legend className="field-label">Khối (không bắt buộc)</legend>
        <div className="segmented">
          {(['10', '11', '12', ''] as const).map((value) => (
            <label key={value || 'none'}>
              <input
                type="radio"
                value={value}
                className="sr-only"
                {...register('grade')}
              />
              <span>{value || 'Bỏ qua'}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Input
        label="Lớp (không bắt buộc)"
        hint="Ví dụ 11A3. Lớp giúp hiện thời khoá biểu và nhóm lớp; ban cán sự lớp duyệt cho bạn vào."
        autoComplete="off"
        error={errors.className?.message}
        {...register('className')}
      />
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
