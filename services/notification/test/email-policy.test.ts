import { expect, it } from 'vitest';
import { notificationEmailPreference } from '@ltt/contracts';
import { emailPolicy } from '../src/application/email-policy.js';

it('email mặc định tắt và chỉ bật đúng loại đã chọn', () => {
  const now = new Date('2026-12-11T08:00:00Z');
  const quiet = { start: 22, end: 7 };
  const prefs = {
    'notification.email.mention': true,
    'notification.email.comment': false,
  };
  expect(emailPolicy(undefined, now, quiet, 420)).toEqual({
    enabled: false,
  });
  expect(
    emailPolicy(prefs[notificationEmailPreference('mention')], now, quiet, 420),
  ).toEqual({ enabled: true });
  expect(
    emailPolicy(prefs[notificationEmailPreference('comment')], now, quiet, 420),
  ).toEqual({ enabled: false });
});

it('dời giờ gửi đến hết giờ yên lặng theo múi giờ Việt Nam', () => {
  expect(
    emailPolicy(
      true,
      new Date('2026-12-11T16:30:00Z'),
      {
        start: 22,
        end: 8,
      },
      420,
    ),
  ).toEqual({ enabled: true, retryAt: new Date('2026-12-12T01:00:00Z') });
});

it('tính đúng mốc kết thúc với múi giờ lệch nửa giờ', () => {
  const now = new Date('2026-12-11T16:30:00Z');
  expect(emailPolicy(true, now, { start: 22, end: 8 }, 330)).toEqual({
    enabled: true,
    retryAt: new Date('2026-12-12T02:30:00Z'),
  });
});
