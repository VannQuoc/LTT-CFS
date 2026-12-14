'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useId } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { p1Client } from '@/features/auth';
import { P1Error } from '@/shared/api/p1-client';
import { Button, ErrorState, Input, Skeleton } from '@/shared/ui';
import { ProfileImages } from './profile-images';
import { myProfileKey, useMyProfile } from './use-my-profile';

/** Cùng quy tắc với Community (docs/api/community.md); server vẫn là nơi kiểm thật. */
const schema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, 'Nhập tên bạn muốn mọi người thấy.')
    .max(100, 'Tên dài tối đa 100 ký tự.'),
  handle: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'Tên người dùng cần từ 3 ký tự.')
    .max(30, 'Tên người dùng dài tối đa 30 ký tự.')
    .regex(
      /^[a-z0-9](?:[a-z0-9._]*[a-z0-9])?$/u,
      'Chỉ dùng chữ thường không dấu, số, dấu chấm, gạch dưới; bắt đầu và kết thúc bằng chữ hoặc số.',
    )
    .refine(
      (value) => !value.includes('..'),
      'Không dùng hai dấu chấm liền nhau.',
    ),
  bio: z.string().max(1000, 'Giới thiệu dài tối đa 1000 ký tự.'),
});
type Values = z.input<typeof schema>;

export function ProfileForm() {
  const client = useQueryClient();
  const router = useRouter();
  const profile = useMyProfile();
  const bioId = useId();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    watch,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (profile.data)
      reset({
        displayName: profile.data.displayName,
        handle: profile.data.handle,
        bio: profile.data.bio,
      });
  }, [profile.data, reset]);

  const onSubmit = handleSubmit(async (raw) => {
    const values = schema.parse(raw);
    const current = profile.data;
    if (!current) return;
    const changes = {
      ...(values.displayName !== current.displayName && {
        displayName: values.displayName,
      }),
      ...(values.handle !== current.handle && { handle: values.handle }),
      ...(values.bio !== current.bio && { bio: values.bio }),
    };
    if (!Object.keys(changes).length) return;
    try {
      const saved = await p1Client.updateMyProfile(changes);
      client.setQueryData(myProfileKey, saved);
      void client.invalidateQueries({ queryKey: ['profile', 'handle'] });
      toast('Đã lưu hồ sơ.');
      router.push('/u/' + encodeURIComponent(saved.handle));
    } catch (cause) {
      if (cause instanceof P1Error && cause.status === 409)
        setError('handle', {
          message: 'Tên người dùng này đã có người dùng hoặc đang được giữ.',
        });
      else if (cause instanceof P1Error && cause.status === 400)
        toast.error(
          'Thông tin chưa hợp lệ. Kiểm tra độ dài tên và giới thiệu.',
        );
      else toast.error('Chưa lưu được hồ sơ, bạn thử lại nhé.');
    }
  });

  if (profile.isPending)
    return (
      <div className="settings-form" aria-busy="true">
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  if (profile.isError)
    return (
      <ErrorState
        title="Chưa tải được hồ sơ"
        action={
          <Button variant="secondary" onClick={() => void profile.refetch()}>
            Thử lại
          </Button>
        }
      />
    );

  const bio = watch('bio') ?? '';
  return (
    <>
      <ProfileImages profile={profile.data} />
      <form noValidate className="settings-form" onSubmit={onSubmit}>
        <Input
          label="Tên hiển thị"
          autoComplete="nickname"
          error={errors.displayName?.message}
          {...register('displayName')}
        />
        <Input
          label="Tên người dùng"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          hint="Đường dẫn trang của bạn là /u/tên-người-dùng. Tên cũ được giữ cho bạn 30 ngày sau khi đổi."
          error={errors.handle?.message}
          {...register('handle')}
        />
        <div className="field">
          <label htmlFor={bioId} className="field-label">
            Giới thiệu
          </label>
          <textarea
            id={bioId}
            rows={4}
            className="field-textarea"
            aria-invalid={errors.bio ? true : undefined}
            aria-describedby={bioId + '-note'}
            {...register('bio')}
          />
          <p
            id={bioId + '-note'}
            className={errors.bio ? 'field-note is-error' : 'field-note'}
          >
            {errors.bio?.message ?? bio.length + '/1000'}
          </p>
        </div>
        <Button type="submit" pending={isSubmitting} disabled={!isDirty}>
          Lưu hồ sơ
        </Button>
      </form>
    </>
  );
}
