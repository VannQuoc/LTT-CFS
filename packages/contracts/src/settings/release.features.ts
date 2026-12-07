import { defineFeatureSection, toggle } from './registry.js';

export const releaseFeatures = defineFeatureSection(
  'release',
  'Phát hành dần',
  {
    'release.campus': toggle(
      false,
      'Campus',
      'Mở Campus theo trường.',
      ['platform', 'school'],
      ['campus'],
      {
        failClosedValue: false,
        maxStaleSeconds: 60,
      },
    ),
  },
);
