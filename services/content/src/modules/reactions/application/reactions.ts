import type { ReactionSummary, ReactionTarget } from '../domain/reaction.js';

export interface ReactionStore {
  change(
    actor: string,
    target: ReactionTarget,
    id: string,
    kind: string | null,
    allowedKinds: readonly string[],
  ): Promise<ReactionSummary | undefined>;
  list(
    actor: string,
    ids: {
      posts?: readonly string[] | undefined;
      comments?: readonly string[] | undefined;
    },
    allowedKinds: readonly string[],
  ): Promise<ReactionSummary[]>;
}
