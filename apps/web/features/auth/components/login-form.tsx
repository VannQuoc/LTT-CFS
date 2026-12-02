'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button, Input } from '@/shared/ui';
import { createAuthClient } from '../api/auth-client';
import { describeDevice } from '../model/device';
import { failureMessage } from '../model/messages';
import { loginFormSchema } from '../model/schemas';
import type { LoginForm as LoginValues } from '../model/schemas';
import { setSession } from '../model/session';
import { FormNotice } from './auth-shell';

const client = createAuthClient();

export function LoginForm() {
  const router = useRouter();
  const [notice, setNotice] = useState<string>();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({ resolver: zodResolver(loginFormSchema) });

  const onSubmit = handleSubmit(async (values) => {
    setNotice(undefined);
    const result = await client.login(
      values,
      describeDevice(navigator.userAgent),
    );
    if (!result.ok) {
      setNotice(failureMessage(result.failure));
      return;
    }
    setSession(result.value.accessToken, result.value.expiresInSeconds);
    router.replace('/');
  });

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
        autoComplete="current-password"
        error={errors.password?.message}
        {...register('password')}
      />
      <Button type="submit" pending={isSubmitting} className="mt-2 w-full">
        Đăng nhập
      </Button>
    </form>
  );
}
