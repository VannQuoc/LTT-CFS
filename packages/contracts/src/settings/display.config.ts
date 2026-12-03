import { z } from 'zod';
import { appearanceId, defaultAppearance } from '../appearance-wire.js';
import { config, defineConfigSection } from './registry.js';

function allowedIds(defaultId: string) {
  return z
    .array(appearanceId)
    .refine(
      (ids) => ids.includes(defaultId) && new Set(ids).size === ids.length,
    );
}

export const displayConfig = defineConfigSection('display', 'Hiển thị', {
  'display.appearance.allowedAccents': config(
    allowedIds(defaultAppearance.accent),
    [
      defaultAppearance.accent,
      'chalk-green',
      'lagoon-teal',
      'ink-purple',
      'courtyard-amber',
      'letter-rose',
    ],
    'Màu nhấn giao diện',
    'Danh sách mã preset màu nhấn được phép lưu theo tài khoản.',
    ['identity'],
  ),
  'display.appearance.allowedFonts': config(
    allowedIds(defaultAppearance.font),
    [defaultAppearance.font, 'system', 'nunito', 'patrick-hand', 'fraunces'],
    'Font giao diện',
    'Danh sách mã font giao diện được phép lưu theo tài khoản.',
    ['identity'],
  ),
});
