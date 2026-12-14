import { z } from 'zod';

export const guestToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/u);
export const guestTokenParams = z.strictObject({ token: guestToken });
export const guestShareTarget = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('profile'), id: z.uuid() }),
  z.strictObject({ kind: z.literal('post'), id: z.uuid() }),
  z.strictObject({
    kind: z.literal('place'),
    schoolId: z.uuid(),
    id: z.uuid(),
  }),
]);
export const guestShareItem = z.strictObject({
  token: guestToken,
  expiresAt: z.iso.datetime(),
});
export const guestPostParams = z.strictObject({ id: z.uuid() });
export const guestPostPreview = z.strictObject({
  id: z.uuid(),
  body: z.string(),
  author: z.strictObject({ id: z.uuid(), displayName: z.string() }).nullable(),
  confessionNumber: z.int().positive().optional(),
});
export const guestPlacePreview = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  hours: z.string(),
  priceMin: z.number(),
  priceMax: z.number(),
  rating: z.number().nullable(),
  reviewCount: z.int().nonnegative(),
});
export const guestPlaceParams = guestPostParams.extend({ schoolId: z.uuid() });
export const guestPlaceRoute = {
  target: 'campus',
  method: 'GET',
  path: '/internal/v1/campus/:schoolId/guest-places/:id',
  permission: 'SERVICE',
  callers: ['gateway'],
} as const;
