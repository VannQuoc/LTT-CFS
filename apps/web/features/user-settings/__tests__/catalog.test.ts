import { describe, expect, it } from 'vitest';
import { asQuietHours, fieldValue, privacyPage } from '../catalog';

const visibility = privacyPage.sections[0]!.fields[0]!;

describe('user settings catalog', () => {
  it('chỉ hiện khoá máy chủ có và giá trị đúng dạng', () => {
    expect(fieldValue(visibility, {})).toBeUndefined();
    expect(
      fieldValue(visibility, { 'privacy.profileVisibility': 'school' }),
    ).toBe('school');
    expect(
      fieldValue(visibility, { 'privacy.profileVisibility': 'galaxy' }),
    ).toBeUndefined();
  });

  it('giờ yên lặng cần hai số nguyên 0–23', () => {
    expect(asQuietHours({ start: 22, end: 7 })).toEqual({ start: 22, end: 7 });
    expect(asQuietHours({ start: 24, end: 7 })).toBeNull();
    expect(asQuietHours({ start: '22', end: 7 })).toBeNull();
    expect(asQuietHours(null)).toBeNull();
  });
});
