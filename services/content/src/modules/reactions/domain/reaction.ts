export type ReactionTarget = 'post' | 'comment';

export interface ReactionSummary {
  target: ReactionTarget;
  id: string;
  counts: Record<string, number>;
  total: number;
  mine: string | null;
}
