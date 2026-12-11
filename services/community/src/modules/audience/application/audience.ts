import { buildAudienceKeys } from '../domain/keys.js';

export interface AudienceStore {
  loadKeys(userId: string): Promise<string[]>;
}

export interface AudienceDetailsStore extends AudienceStore {
  loadDetails(userId: string): Promise<{
    keys: string[];
    revision: number;
    blockedUserIds: string[];
    spaces: string[];
    accountId: string | null;
  }>;
}

export async function audienceFor(store: AudienceStore, userId: string) {
  return buildAudienceKeys(await store.loadKeys(userId));
}
