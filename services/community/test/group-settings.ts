import { settingsRegistry } from '@ltt/contracts';
import type {
  GroupFeature,
  GroupSetting,
  GroupSettings,
} from '../src/modules/groups/application/groups.js';

type Context = {
  school: string;
  group: string;
  groupKind: 'school' | 'grade' | 'class' | 'club' | 'independent';
};
export class TestGroupSettings implements GroupSettings {
  readonly features: Partial<Record<GroupFeature, boolean>> = {};
  readonly numbers: Partial<Record<GroupSetting, number>> = {};
  lastContext?: Context;

  get(key: GroupFeature, context: Context): boolean;
  get(key: GroupSetting): number;
  get(key: GroupFeature | GroupSetting, context?: Context) {
    if (context) {
      this.lastContext = context;
      return (
        this.features[key as GroupFeature] ?? settingsRegistry[key].default
      );
    }
    return this.numbers[key as GroupSetting] ?? settingsRegistry[key].default;
  }
}
