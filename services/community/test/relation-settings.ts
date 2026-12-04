import { settingsRegistry } from '@ltt/contracts';
import type {
  RelationLimit,
  RelationSettings,
} from '../src/modules/relations/application/relations.js';

type PrivacyKey = 'privacy.privateAccount';
export class TestRelationSettings implements RelationSettings {
  readonly numbers: Partial<Record<RelationLimit, number>> = {};
  readonly privateUsers: ReadonlySet<string>;
  unreadable: 'throw' | 'undefined' | undefined;

  constructor(privateUsers: ReadonlySet<string> = new Set()) {
    this.privateUsers = privateUsers;
  }

  get(key: PrivacyKey, context: { user: string }): boolean | undefined;
  get(key: RelationLimit): number;
  get(
    key: RelationLimit | PrivacyKey,
    context?: { user: string },
  ): boolean | number | undefined {
    if (key === 'privacy.privateAccount') {
      if (this.unreadable === 'throw')
        throw new Error('Không đọc được cài đặt');
      if (this.unreadable === 'undefined') return undefined;
      return this.privateUsers.has(context!.user);
    }
    return this.numbers[key] ?? settingsRegistry[key].default;
  }
}
