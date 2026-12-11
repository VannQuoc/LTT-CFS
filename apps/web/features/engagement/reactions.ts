'use client';

import { useQuery } from '@tanstack/react-query';
import { p1Client } from '@/features/auth';
import { createReactionLoader, reactionKey } from './reaction-model';

const loadReaction = createReactionLoader((ids) => p1Client.reactions(ids));

export function useReaction(id: string) {
  return useQuery({
    queryKey: reactionKey(id),
    queryFn: () => loadReaction(id),
    staleTime: 60_000,
  });
}
