import { z } from 'zod';
import { createRegistry } from './registry.js';
import { authConfig, identityConfig } from './auth.config.js';
import { campusConfig, campusFeatures } from './campus.config.js';
import {
  communityConfig,
  communityRolePresetConstraint,
} from './community.config.js';
import {
  confessionGuestFeatures,
  profileConfig,
  profileFeatures,
  webGuestConfig,
} from './discovery.settings.js';
import { contentConfig } from './content.config.js';
import { displayConfig } from './display.config.js';
import { emailConfig, emailFeatures } from './email.config.js';
import { feedConfig } from './feed.config.js';
import { mediaConfig } from './media.config.js';
import { messagingConfig } from './messaging.config.js';
import { moderationConfig } from './moderation.config.js';
import { notificationConfig } from './notification.config.js';
import { opsConfig } from './ops.config.js';
import { ratelimitConfig } from './ratelimit.config.js';
import { realtimeConfig } from './realtime.config.js';
import { retentionConfig } from './retention.config.js';
import { authFeatures } from './auth.features.js';
import { contentFeatures } from './content.features.js';
import { displayFeatures } from './display.features.js';
import { groupFeatures } from './group.features.js';
import { notificationFeatures } from './notification.features.js';
import { opsFeatures } from './ops.features.js';
import { privacyFeatures } from './privacy.features.js';
import { releaseFeatures } from './release.features.js';
import { safetyFeatures } from './safety.features.js';

export * from './registry.js';
export * from './admin-metadata.js';
export { scannerThresholds } from './media.config.js';
export const configConstraints = [
  mediaConfig.constraint,
  communityRolePresetConstraint,
];

export const configSections = [
  authConfig,
  identityConfig,
  campusConfig,
  communityConfig,
  profileConfig,
  webGuestConfig,
  contentConfig,
  displayConfig,
  emailConfig,
  feedConfig,
  mediaConfig,
  messagingConfig,
  moderationConfig,
  notificationConfig,
  opsConfig,
  ratelimitConfig,
  realtimeConfig,
  retentionConfig,
] as const;
export const featureSections = [
  authFeatures,
  contentFeatures,
  confessionGuestFeatures,
  profileFeatures,
  displayFeatures,
  groupFeatures,
  notificationFeatures,
  emailFeatures,
  campusFeatures,
  opsFeatures,
  privacyFeatures,
  releaseFeatures,
  safetyFeatures,
] as const;
export const settingsRegistry = createRegistry([
  ...configSections,
  ...featureSections,
]);
export type SettingKey = keyof typeof settingsRegistry;
export type SettingValue<K extends SettingKey> = z.output<
  (typeof settingsRegistry)[K]['schema']
>;

export function isSettingKey(value: string): value is SettingKey {
  return Object.hasOwn(settingsRegistry, value);
}

export {
  notificationGroupingKey,
  notificationQuietHours,
} from './notification.features.js';
