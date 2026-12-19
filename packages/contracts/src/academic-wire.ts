import { z } from 'zod';

export const studentGrade = z.union([
  z.literal(10),
  z.literal(11),
  z.literal(12),
]);
export const academicChoice = z.strictObject({
  grade: studentGrade.optional(),
  classId: z.uuid().optional(),
  className: z.string().trim().min(1).max(100).optional(),
});
export const academicRegistration = academicChoice.extend({
  schoolName: z.string().trim().min(1),
});
export const academicClass = z.strictObject({ id: z.uuid(), name: z.string() });
export const academicState = z.strictObject({
  grade: studentGrade.nullable(),
  cohort: z
    .string()
    .regex(/^K\d+$/u)
    .nullable(),
  class: academicClass.nullable(),
});
export const academicFields = {
  grade: studentGrade.nullable().optional(),
  cohort: z.string().nullable().optional(),
  class: academicClass.nullable().optional(),
};
const empty = z.strictObject({});
const base = { target: 'community', callers: ['gateway'] } as const;
export const academicRoutes = {
  classes: {
    ...base,
    method: 'GET',
    path: '/internal/v1/community/schools/:schoolId/classes',
    publicPath: '/api/community/schools/:schoolId/classes',
    permission: 'PUBLIC',
    params: z.strictObject({ schoolId: z.uuid() }),
    query: z.strictObject({ cursor: z.uuid().optional() }),
    body: empty,
    result: z.strictObject({
      items: z.array(academicClass.extend({ grade: studentGrade.nullable() })),
      nextCursor: z.uuid().nullable(),
    }),
  },
  me: {
    ...base,
    method: 'GET',
    path: '/internal/v1/community/me/academic',
    publicPath: '/api/community/me/academic',
    permission: 'OWN_SESSION',
    params: empty,
    query: empty,
    body: empty,
    result: academicState,
  },
  change: {
    ...base,
    method: 'PUT',
    path: '/internal/v1/community/me/academic',
    publicPath: '/api/community/me/academic',
    permission: 'OWN_SESSION',
    params: empty,
    query: empty,
    body: academicChoice
      .extend({ schoolId: z.uuid() })
      .refine(
        (v) =>
          !(v.classId && v.className) &&
          (v.classId !== undefined || v.className !== undefined),
      ),
    result: academicState.extend({ pendingClassId: z.uuid().nullable() }),
  },
} as const;
export const identityStudentVerified = 'identity.student.verified.v1';
export const studentVerifiedPayload = z.strictObject({
  userId: z.uuid(),
  academic: academicRegistration,
});
