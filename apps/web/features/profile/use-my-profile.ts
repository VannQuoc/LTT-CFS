'use client';

import { useQuery } from '@tanstack/react-query';
import { p1Client } from '@/features/auth';

export const myProfileKey = ['profile', 'me'] as const;

/** Hồ sơ cộng đồng của phiên hiện tại; lần gọi đầu tự tạo tài khoản cá nhân. */
export function useMyProfile() {
  return useQuery({
    queryKey: myProfileKey,
    queryFn: ({ signal }) => p1Client.myProfile(signal),
    staleTime: 5 * 60_000,
  });
}
