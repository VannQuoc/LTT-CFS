import { z } from 'zod';

export const searchQuery = z.strictObject({
  q: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .regex(/[\p{L}\p{N}]/u),
  limit: z
    .string()
    .regex(/^[1-9]\d{0,2}$/u)
    .optional(),
});

export const searchSchoolParams = z.strictObject({ schoolId: z.uuid() });
export const accountSearchResults = z.array(
  z.strictObject({
    id: z.uuid(),
    handle: z.string(),
    displayName: z.string(),
  }),
);
export const groupSearchResults = z.array(
  z.strictObject({
    id: z.uuid(),
    name: z.string(),
    schoolId: z.uuid(),
  }),
);
export const placeSearchResults = z.array(
  z.strictObject({
    id: z.uuid(),
    name: z.string(),
    categoryId: z.uuid(),
  }),
);
