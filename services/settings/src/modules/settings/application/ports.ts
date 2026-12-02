import type { Override, VersionedOverride } from '../domain/state.js';

export type Address = {
  layer: 'config' | 'feature';
  key: string;
  scope: 'platform' | 'school' | 'group';
  scopeId?: string | undefined;
};

export type HistoryEntry = VersionedOverride & {
  changedAt: Date;
  actorId: string;
  reason: string | null;
};

export interface SettingsStore {
  change(
    address: Address,
    expectedVersion: number,
    audit: { actorId: string; reason: string | undefined; requestId: string },
    decide: (
      historical: (version: number) => Promise<Override | undefined>,
    ) => Promise<Override>,
  ): Promise<VersionedOverride>;
  history(
    address: Address,
    before: number,
    limit: number,
  ): Promise<readonly HistoryEntry[]>;
}

export type Permission =
  'PLATFORM_ADMIN' | 'MANAGE_SCHOOL_SETTINGS' | 'MANAGE_GROUP';
export type Actor = { id: string };
export type Authorize = (
  actor: Actor,
  permission: Permission,
  scopeId: string | undefined,
) => Promise<boolean>;
export type Definition = {
  address: Address;
  lockable: boolean;
  highRisk: boolean;
  validate: (value: unknown) => import('../domain/state.js').Value;
  requirements: readonly string[];
};
