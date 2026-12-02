import { defineFeatureSection, toggle } from './registry.js';

export const displayFeatures = defineFeatureSection('display', 'Hiển thị', {
  'display.decorativeFonts': toggle(
    true,
    'Dùng font trang trí',
    'Hiện font trang trí theo lựa chọn cá nhân.',
    ['user'],
    ['web'],
  ),
});
