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

export const groupDiscoverability = z.enum(['hidden', 'discoverable']);
export const groupJoinPolicy = z.enum([
  'open',
  'request_approval',
  'invite_only',
]);
export const groupDiscoverySettings = z.strictObject({
  discoverability: groupDiscoverability,
  joinPolicy: groupJoinPolicy,
});
export const discoverGroupsQuery = z.strictObject({
  limit: searchQuery.shape.limit,
  schoolId: z.uuid().optional(),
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
    joinPolicy: groupJoinPolicy.optional(),
  }),
);
export const placeSearchResults = z.array(
  z.strictObject({
    id: z.uuid(),
    name: z.string(),
    categoryId: z.uuid(),
  }),
);
