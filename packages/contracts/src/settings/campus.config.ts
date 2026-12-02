import { z } from 'zod';
import { config, defineConfigSection } from './registry.js';

export const campusConfig = defineConfigSection(
  'campus',
  'Tiện ích học đường',
  {
    'campus.crawl.intervalMinutes': config(
      z.int().min(1),
      30,
      'Chu kỳ crawl',
      'Khoảng cách giữa hai lần đọc tin trường.',
      ['campus'],
      { unit: 'phút' },
    ),
  },
);
