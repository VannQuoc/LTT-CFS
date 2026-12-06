import { buildAudienceKeys } from '../domain/keys.js';

export interface AudienceStore {
  loadKeys(userId: string): Promise<string[]>;
}

export async function audienceFor(store: AudienceStore, userId: string) {
  return buildAudienceKeys(await store.loadKeys(userId));
}
