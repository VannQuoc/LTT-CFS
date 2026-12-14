export type ModerationReason =
  | 'spam'
  | 'harassment'
  | 'hate'
  | 'nudity'
  | 'threat'
  | 'personal_information'
  | 'self_harm'
  | 'immediate_danger'
  | 'other';

export type ModerationPriority = 'normal' | 'high' | 'urgent';

export interface ModerationReport {
  targetType: 'post' | 'comment' | 'teacher_review' | 'message';
  targetId: string;
  version: number;
  reason: ModerationReason;
  ruleId?: string | undefined;
  note?: string | undefined;
}
