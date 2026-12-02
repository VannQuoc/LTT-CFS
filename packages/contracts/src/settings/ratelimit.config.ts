import { defineConfigSection } from './registry.js';

export const ratelimitConfig = defineConfigSection(
  'ratelimit',
  'Giới hạn tần suất',
  {},
);
