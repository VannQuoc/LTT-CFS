import {
  activityReference,
  campusContributionSubjects,
  campusContributionDecided,
  communityActivityPayload,
  communityActivitySubjects,
  contentActivitySubjects,
  eventEnvelope,
  moderationActivitySubject,
  timetableSubject,
  timetableNotice,
} from '@ltt/contracts';
import type {
  activityNoticeType,
  contentNotificationQuery,
} from '@ltt/contracts';
import { z } from 'zod';
import { NotificationTypeRegistry } from '../domain/notification-types.js';
import type { PgActivity } from './pg-activity.js';
import type { createUpstream } from './upstream.js';

type ContentKind = z.output<typeof contentNotificationQuery>['kind'];
type CommunityKind = keyof typeof communityActivitySubjects;
type Type = z.output<typeof activityNoticeType> | 'appeal_decision';

type Target = {
  recipientId: string;
  objectId: string;
  postId?: string;
  outcome?: 'uphold' | 'reduce' | 'overturn';
};

export type ActivityNotice = {
  recipientId: string;
  objectId: string;
  postId: string | null;
  type: Type;
  outcome: Target['outcome'] | null;
  occurredAt: string;
};

type Definition = {
  type: Type;
  subject: string;
  resolve(payload: unknown): Promise<Target | null>;
};

const envelope = eventEnvelope.extend({
  occurred_at: z.iso.datetime(),
  version: z.literal(1),
});

export function consumeActivity(
  store: Pick<PgActivity, 'add' | 'deletePost'>,
  upstream: Pick<
    ReturnType<typeof createUpstream>,
    'eligible' | 'loadContent' | 'loadAppeal'
  >,
  window: (type: Type) => number,
) {
  const content = (type: ContentKind): Definition => ({
    type,
    subject: contentActivitySubjects[type],
    resolve: async (payload) =>
      (await upstream.loadContent(type, activityReference.parse(payload).id))
        .notice,
  });
  const community = (type: CommunityKind): Definition => ({
    type,
    subject: communityActivitySubjects[type],
    async resolve(payload) {
      const { actorId, recipientId, id } =
        communityActivityPayload.parse(payload);
      if (
        actorId === recipientId ||
        !(await upstream.eligible(recipientId, actorId))
      )
        return null;
      return { recipientId, objectId: id };
    },
  });

  const registry = new NotificationTypeRegistry<Definition>([
    content('comment'),
    content('reply'),
    content('reaction'),
    content('mention'),
    content('post_removed'),
    community('follow'),
    community('friend_request'),
    community('friend_accept'),
    community('join_approved'),
    community('join_rejected'),
    {
      subject: timetableSubject,
      type: 'timetable_changed',
      async resolve(payload) {
        const { recipientId, versionId } = timetableNotice.parse(payload);
        return (await upstream.eligible(recipientId))
          ? { recipientId, objectId: versionId }
          : null;
      },
    },
    ...(['approved', 'rejected'] as const).map((outcome): Definition => ({
      subject: campusContributionSubjects[outcome],
      type: `place_${outcome}`,
      async resolve(payload) {
        const event = campusContributionDecided.parse(payload);
        return {
          recipientId: event.recipientId,
          objectId: event.placeId ?? event.contributionId,
        };
      },
    })),
    {
      type: 'appeal_decision',
      subject: moderationActivitySubject,
      async resolve(payload) {
        const { notice } = await upstream.loadAppeal(
          activityReference.parse(payload).id,
        );
        if (
          !notice ||
          notice.actorId === notice.recipientId ||
          !(await upstream.eligible(notice.recipientId, notice.actorId))
        )
          return null;
        return notice;
      },
    },
  ]);

  return async (event: unknown, subject: string) => {
    const {
      event_id: id,
      payload,
      occurred_at: occurredAt,
    } = envelope.parse(event);
    const name = subject.slice('evt.'.length);
    if (name === contentActivitySubjects.post_deleted)
      return store.deletePost(
        id,
        activityReference.parse(payload).id,
        occurredAt,
      );
    const definition = registry.get(name);
    if (!definition) throw new Error('Chủ đề hoạt động không hợp lệ.');
    const target = await definition.resolve(payload);
    await store.add(
      id,
      target && {
        recipientId: target.recipientId,
        objectId: target.objectId,
        postId: target.postId ?? null,
        outcome: target.outcome ?? null,
        type: definition.type,
        occurredAt,
      },
      window(definition.type),
    );
  };
}
