import { z } from 'zod';
import { config, defineConfigSection } from './registry.js';

export const emailConfig = defineConfigSection('email', 'Email', {
  'email.stagingAllowlist': config(
    z.array(z.email()),
    [],
    'Danh sách nhận email thử',
    'Giới hạn người nhận email trên staging.',
    ['notification'],
    { risk: 'high' },
  ),
});
