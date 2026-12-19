'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button, Input } from '@/shared/ui';
import { ProgressLink } from '@/shared/ui/progress-link';
import { failureMessage } from '../model/messages';
import { forgotFormSchema, resetFormSchema } from '../model/schemas';
import type { ForgotForm, ResetForm } from '../model/schemas';
import { authClient } from '../model/session-runtime';
import { FormNotice } from './auth-shell';

/** Xin thư đặt lại mật khẩu; luôn báo cùng một câu dù email có tài khoản hay không. */
export function ForgotPasswordForm() {
  const [notice, setNotice] = useState<{
    tone: 'error' | 'success';
    text: string;
  }>();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotForm>({ resolver: zodResolver(forgotFormSchema) });

  const onSubmit = handleSubmit(async ({ email }) => {
    setNotice(undefined);
    const result = await authClient.requestPasswordReset(email);
    setNotice(
      result.ok
        ? {
            tone: 'success',
            text: 'Nếu email này có tài khoản, thư đặt lại mật khẩu sẽ tới trong vài phút. Xem cả mục Spam nhé.',
          }
        : { tone: 'error', text: failureMessage(result.failure) },
    );
  });

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
      {notice ? (
        <FormNotice tone={notice.tone}>{notice.text}</FormNotice>
      ) : null}
      <Input
        label="Email"
        type="email"
        autoComplete="email"
        inputMode="email"
        error={errors.email?.message}
        {...register('email')}
      />
      <Button type="submit" pending={isSubmitting} className="w-full">
        Gửi liên kết
      </Button>
      <ProgressLink href="/login" className="auth-forgot">
        Quay lại đăng nhập
      </ProgressLink>
    </form>
  );
}

/** Đặt mật khẩu mới từ liên kết trong thư; mã nằm ở phần # nên không lên máy chủ web. */
export function ResetPasswordForm() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>();
  // Giữ mã đã đọc: effect chạy lại (StrictMode) sau khi đã xoá # thì không mất mã.
  const read = useRef<string | null>(null);
  const [notice, setNotice] = useState<string>();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetForm>({ resolver: zodResolver(resetFormSchema) });

  useEffect(() => {
    const value =
      read.current ??
      new URLSearchParams(window.location.hash.slice(1)).get('token');
    read.current = value || null;
    setToken(value || null);
    // Xoá mã khỏi thanh địa chỉ để không lọt vào lịch sử hay ảnh chụp màn hình.
    if (value) history.replaceState(null, '', window.location.pathname);
  }, []);

  const onSubmit = handleSubmit(async ({ password }) => {
    if (!token) return;
    setNotice(undefined);
    const result = await authClient.confirmPasswordReset(token, password);
    if (!result.ok) {
      setNotice(failureMessage(result.failure));
      return;
    }
    router.replace('/login?reset=1');
  });

  if (token === undefined) return null;
  if (token === null)
    return (
      <div className="flex flex-col gap-4">
        <FormNotice tone="error">
          Liên kết thiếu mã đặt lại. Mở lại liên kết trong thư, hoặc xin liên
          kết mới.
        </FormNotice>
        <Button asChild variant="secondary" className="w-full">
          <ProgressLink href="/forgot-password">Xin liên kết mới</ProgressLink>
        </Button>
      </div>
    );
  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
      {notice ? <FormNotice tone="error">{notice}</FormNotice> : null}
      <Input
        label="Mật khẩu mới"
        type="password"
        autoComplete="new-password"
        error={errors.password?.message}
        {...register('password')}
      />
      <Input
        label="Nhập lại mật khẩu mới"
        type="password"
        autoComplete="new-password"
        error={errors.confirm?.message}
        {...register('confirm')}
      />
      <Button type="submit" pending={isSubmitting} className="w-full">
        Đổi mật khẩu
      </Button>
    </form>
  );
}
