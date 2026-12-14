import { z } from 'zod';
import { P1Error, profileSchema, segment } from './p1-client';

// Bản xem trước cho khách (docs/api/profiles-and-guest.md, guest-wire.ts). Không
// gửi token: trang khách mở được khi chưa đăng nhập.
const guestPost = z
  .object({
    id: z.string(),
    body: z.string(),
    author: z.object({ id: z.string(), displayName: z.string() }).nullable(),
    confessionNumber: z.int().positive().optional(),
  })
  // Confession luôn không có tác giả, kể cả khi server gửi nhầm.
  .transform((post) =>
    post.confessionNumber !== undefined ? { ...post, author: null } : post,
  );
const guestPlace = z.object({
  id: z.string(),
  name: z.string(),
  hours: z.string(),
  priceMin: z.number(),
  priceMax: z.number(),
  rating: z.number().nullable(),
  reviewCount: z.int().nonnegative(),
});
const preview = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('post'), item: guestPost }),
  z.object({
    kind: z.literal('profile'),
    item: profileSchema,
    posts: z.array(guestPost).default([]),
  }),
  z.object({ kind: z.literal('place'), item: guestPlace }),
]);

export type GuestPost = z.output<typeof guestPost>;
export type GuestPreview = z.output<typeof preview>;

export function createGuestClient(request: typeof fetch) {
  return {
    async resolve(token: string, signal?: AbortSignal) {
      const response = await request(
        '/api/community/guest-shares/' + segment(token),
        { credentials: 'omit', cache: 'no-store', signal },
      );
      if (!response.ok) throw new P1Error(response.status);
      const parsed = preview.safeParse(await response.json().catch(() => null));
      if (!parsed.success)
        throw new P1Error(response.status, 'invalid_response');
      return parsed.data;
    },
  };
}
