'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button, Input } from '@/shared/ui';
import { ProgressLink } from '@/shared/ui/progress-link';
import { describeDevice } from '../model/device';
import { failureMessage } from '../model/messages';
import { loginFormSchema } from '../model/schemas';
import type { LoginForm as LoginValues } from '../model/schemas';
import { authClient, sessionSync } from '../model/session-runtime';
import { FormNotice } from './auth-shell';

export function LoginForm() {
  const router = useRouter();
  const [notice, setNotice] = useState<string>();
  const [resetDone, setResetDone] = useState(false);
  // Vừa đổi mật khẩu xong thì báo một câu; đọc từ URL sau khi gắn để trang vẫn tĩnh.
  useEffect(() => {
    setResetDone(
      new URLSearchParams(window.location.search).get('reset') === '1',
    );
  }, []);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({ resolver: zodResolver(loginFormSchema) });

  const onSubmit = handleSubmit(async (values) => {
    setNotice(undefined);
    const result = await authClient.login(
      values,
      describeDevice(navigator.userAgent),
    );
    if (!result.ok) {
      setNotice(failureMessage(result.failure));
      return;
    }
    sessionSync().publish(result.value);
    router.replace('/feed');
  });

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
      {notice ? (
        <FormNotice tone="error">{notice}</FormNotice>
      ) : resetDone ? (
        <FormNotice tone="success">
          Đã đổi mật khẩu. Đăng nhập bằng mật khẩu mới nhé.
        </FormNotice>
      ) : null}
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
        autoComplete="current-password"
        error={errors.password?.message}
        {...register('password')}
      />
      <ProgressLink href="/forgot-password" className="auth-forgot">
        Quên mật khẩu?
      </ProgressLink>
      <Button type="submit" pending={isSubmitting} className="w-full">
        Đăng nhập
      </Button>
    </form>
  );
}
