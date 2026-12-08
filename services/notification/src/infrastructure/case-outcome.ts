import {
  moderationCaseClosed,
  moderationCaseClosedPayload,
} from '@ltt/contracts';
import { z } from 'zod';

import type {
  Notice,
  NotificationType,
  ResolveReports,
} from '../domain/notification-types.js';

const envelope = z
  .strictObject({
    event_id: z.uuid(),
    entity_id: z.uuid(),
    version: z.int().positive(),
    payload: moderationCaseClosedPayload,
  })
  .refine(({ entity_id, payload }) => entity_id === payload.caseId);

export class CaseOutcome implements NotificationType {
  readonly subject = moderationCaseClosed;
  readonly type = 'case_outcome';
  readonly template = 'Báo cáo của bạn đã được xử lý';
  readonly channels = ['in_app', 'push'] as const;
  readonly pushPreference = 'notification.push.caseOutcome';

  async resolve(event: unknown, loadReports: ResolveReports) {
    const { event_id: eventId, payload } = envelope.parse(event);
    const { reports } = await loadReports(payload.caseId, payload.closedAt);
    return {
      eventId,
      notices: reports.map(({ recipientId, reportId }): Notice => ({
        recipientId,
        objectId: reportId,
        outcome: payload.outcome,
        occurredAt: payload.closedAt,
      })),
    };
  }
}
