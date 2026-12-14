import { describe, expect, expectTypeOf, test } from 'vitest';
import { z } from 'zod';
import { readFileSync } from 'node:fs';
import {
  config,
  adminSettingMetadata,
  configSections,
  createRegistry,
  defineConfigSection,
  defineFeatureSection,
  featureSections,
  scannerThresholds,
  settingsRegistry,
} from '../src/index.js';
import type { SettingValue } from '../src/index.js';

describe('registry', () => {
  test('mọi khóa có siêu dữ liệu cho quản trị và kiểu nhập số có bước', () => {
    const sections = [...configSections, ...featureSections];
    const keys = new Set<string>();
    for (const { id, label, entries } of sections) {
      expect(label).toBeTruthy();
      for (const [key, setting] of Object.entries(entries)) {
        keys.add(key);
        const metadata = adminSettingMetadata(id, key, setting);
        expect(metadata).toMatchObject({ category: id });
        expect(
          metadata.group && metadata.groupLabel && metadata.unit,
        ).toBeTruthy();
        expect(
          setting.label && setting.description && setting.scopes.length,
        ).toBeTruthy();
        expect(['live', 'restart']).toContain(setting.apply);
        expect(['normal', 'high']).toContain(setting.risk);
        expect(setting.schema.safeParse(setting.default).success).toBe(true);
        if (typeof setting.default === 'number')
          expect(metadata.schema).toHaveProperty('x-step');
      }
    }
    expect([...keys].sort()).toEqual(Object.keys(settingsRegistry).sort());
    const tolerance = settingsRegistry['email.webhook.toleranceSeconds'];
    expect(tolerance.schema.safeParse(0).success).toBe(false);
    expect(tolerance.schema.safeParse(301).success).toBe(false);
    expect(
      adminSettingMetadata('email', 'email.webhook.toleranceSeconds', tolerance)
        .schema,
    ).toMatchObject({ minimum: 1, maximum: 300, 'x-step': 1 });
  });

  test('đường chạy đã chuyển đổi đọc khóa thay vì găm lại giá trị vận hành', () => {
    const read = (file: string) =>
      readFileSync(
        new URL(`../../../services/${file}`, import.meta.url),
        'utf8',
      );
    const identity = read('identity/src/app.module.ts');
    expect(identity).toMatch(
      /toleranceSeconds:\s*\(\)\s*=>\s*setting\('email\.webhook\.toleranceSeconds'\)/u,
    );
    expect(
      read(
        'identity/src/modules/credentials/infrastructure/email-signatures.ts',
      ),
    ).toMatch(/Math\.abs\(now - Number\(timestamp\)\) > toleranceSeconds/u);
    const worker = read('media/src/infrastructure/worker.ts');
    expect(worker).toMatch(/LIMIT \$\{media\.settings\.sweepBatchSize\(\)\}/u);
    expect(worker).toMatch(
      /make_interval\(mins => \$\{media\.settings\.expiredGraceMinutes\(\)\}\)/u,
    );
    const notification = read('notification/src/app.module.ts');
    for (const key of ['pollMs', 'retryMs', 'upstreamTimeoutMs'])
      expect(notification).toContain(
        `settings.get('email.notification.${key}')`,
      );
  });
  test('kiểm giới hạn và mặc định của cấu hình xoá tài khoản', () => {
    for (const [key, min, max, defaultValue] of [
      ['identity.erasure.reauthMinutes', 1, 60, 15],
      ['identity.erasure.jobIntervalMinutes', 5, 1440, 60],
      ['identity.erasure.completionRetryMinutes', 15, 1440, 60],
      ['identity.erasure.batchSize', 1, 500, 50],
      ['identity.erasure.ledgerRetentionDays', 30, 3650, 120],
    ] as const) {
      const definition = settingsRegistry[key];
      expect(definition).toMatchObject({
        default: defaultValue,
        readers: ['identity'],
        scopes: ['platform'],
        apply: 'live',
      });
      for (const valid of [min, max])
        expect(definition.schema.safeParse(valid).success).toBe(true);
      for (const invalid of [min - 1, max + 1, min + 0.5])
        expect(definition.schema.safeParse(invalid).success).toBe(false);
    }
  });

  test('kiểm giới hạn và mặc định cho cấu hình tài khoản Community', () => {
    const integers = [
      ['community.handle.reserveDays', 1, 365, 30],
      ['community.profile.displayNameMaxLength', 1, 100, 64],
      ['community.profile.bioMaxLength', 0, 1000, 300],
      ['community.account.maxManagers', 1, 100, 20],
      ['community.join.rejectionLimit', 1, 20, 3],
      ['community.join.cooldownDays', 1, 90, 7],
      ['community.invite.defaultHours', 1, 720, 168],
      ['community.invite.maxHours', 1, 8760, 720],
      ['community.invite.maxUses', 1, 10000, 1000],
      ['community.group.pageSize', 1, 100, 20],
      ['community.role.maxPerGroup', 1, 250, 100],
      ['community.space.maxPerGroup', 3, 100, 30],
      ['community.tag.maxPerGroup', 1, 500, 200],
      ['community.tag.maxPerMember', 1, 50, 20],
      ['community.moderation.maxTimeoutMinutes', 1, 40320, 40320],
      ['community.member.pageSize', 1, 100, 50],
      ['community.audit.pageSize', 1, 100, 50],
      ['community.follow.maxFollowing', 1, 20000, 5000],
      ['community.friend.max', 1, 20000, 5000],
      ['community.block.max', 1, 50000, 10000],
      ['community.mute.max', 1, 50000, 10000],
      ['community.relation.pageSize', 1, 100, 30],
      ['community.relation.maxBatch', 1, 100, 50],
    ] as const;
    for (const [key, min, max, defaultValue] of integers) {
      const definition = settingsRegistry[key];
      expect(definition).toMatchObject({
        default: defaultValue,
        readers: ['community'],
        scopes: ['platform'],
        apply: 'live',
      });
      for (const valid of [min, max])
        expect(definition.schema.safeParse(valid).success).toBe(true);
      for (const invalid of [min - 1, max + 1, min + 0.5])
        expect(definition.schema.safeParse(invalid).success).toBe(false);
    }
    const reserved = settingsRegistry['community.handle.reserved'];
    expect(reserved.readers).toEqual(['community']);
    expect(reserved.default).toEqual([
      'admin',
      'administrator',
      'api',
      'confession',
      'help',
      'ltt',
      'mod',
      'moderator',
      'root',
      'settings',
      'support',
      'system',
    ]);
    const handles = Array.from(
      { length: 201 },
      (_, number) => `test_${number}`,
    );
    for (const valid of [[], handles.slice(0, 200)])
      expect(reserved.schema.safeParse(valid).success).toBe(true);
    for (const invalid of [handles, ['admin', 'admin'], ['Admin'], ['a..b']])
      expect(reserved.schema.safeParse(invalid).success).toBe(false);
  });

  test('gom đủ các mục trong plan và xác thực các giá trị khai báo', () => {
    expect(configSections.map(({ id }) => id)).toEqual([
      'auth',
      'identity',
      'campus',
      'community',
      'profile',
      'web',
      'content',
      'display',
      'email',
      'feed',
      'media',
      'messaging',
      'moderation',
      'notification',
      'ops',
      'ratelimit',
      'realtime',
      'retention',
    ]);
    expect(featureSections.map(({ id }) => id)).toEqual([
      'auth',
      'content',
      'confession',
      'profile',
      'display',
      'group',
      'notification',
      'email',
      'campus',
      'ops',
      'privacy',
      'release',
      'safety',
    ]);
    expect(Object.keys(settingsRegistry).length).toBeGreaterThan(60);
    for (const entry of Object.values(settingsRegistry)) {
      expect(entry.schema.safeParse(entry.default).success).toBe(true);
    }
    expectTypeOf<SettingValue<'privacy.dmFrom'>>().toEqualTypeOf<
      'everyone' | 'friends'
    >();
    expectTypeOf<
      SettingValue<'media.upload.maxImageMB'>
    >().toEqualTypeOf<number>();
  });

  test('giữ preset mặc định và từ chối ID trùng trong danh sách giao diện', () => {
    const accents =
      settingsRegistry['display.appearance.allowedAccents'].schema;
    const fonts = settingsRegistry['display.appearance.allowedFonts'].schema;
    expect(accents.safeParse(['uniform-blue', 'new-preset']).success).toBe(
      true,
    );
    expect(accents.safeParse(['new-preset']).success).toBe(false);
    expect(fonts.safeParse(['lexend', 'lexend']).success).toBe(false);
    expect(fonts.safeParse(['lexend', 'Invalid Font']).success).toBe(false);
  });

  test('giới hạn danh sách loại cảm xúc và kích thước lô', () => {
    const kinds = settingsRegistry['content.reaction.kinds'];
    const maxBatch = settingsRegistry['content.reaction.maxBatch'];
    expect(kinds.default).toEqual([
      'like',
      'love',
      'haha',
      'wow',
      'sad',
      'angry',
    ]);
    expect(kinds.readers).toEqual(['content', 'web']);
    const options = Array.from({ length: 13 }, (_, i) =>
      String.fromCharCode(97 + i),
    );
    expect(kinds.schema.parse(options.slice(0, 12))).toHaveLength(12);
    for (const input of [[], ['like', 'like'], ['Like'], options])
      expect(kinds.schema.safeParse(input).success).toBe(false);
    expect(maxBatch.default).toBe(50);
    expect(maxBatch.schema.parse(1)).toBe(1);
    expect(maxBatch.schema.parse(100)).toBe(100);
    for (const input of [0, 1.5, 101])
      expect(maxBatch.schema.safeParse(input).success).toBe(false);
  });

  test('từ chối khoá trùng giữa config và tính năng', () => {
    const definition = config(z.int(), 1, 'Nhãn', 'Mô tả', ['test']);
    const entries = { 'test.sample': definition };
    expect(() =>
      createRegistry([
        defineConfigSection('test', 'Thử', entries),
        defineFeatureSection('test', 'Thử', entries),
      ]),
    ).toThrow('Khoá trùng: test.sample');
  });

  test('từ chối mặc định ngoài khoảng và tên khoá chứa bí mật', () => {
    const definition = config(z.int().min(1).max(2), 0, 'Nhãn', 'Mô tả', [
      'test',
    ]);
    expect(() =>
      createRegistry([
        defineConfigSection('test', 'Thử', { 'test.sample': definition }),
      ]),
    ).toThrow('Giá trị khai báo không qua schema');
    expect(() =>
      createRegistry([
        defineConfigSection('test', 'Thử', { 'test.token': definition }),
      ]),
    ).toThrow('Tên khoá dành cho bí mật');
  });

  test.each([
    ['media.upload.maxImageMB', 0, 1, 25, 26],
    ['media.scanner.restrictedThreshold', 0.49, 0.5, 0.99, 1],
    ['media.signedUrlMinutes', 0, 1, 60, 61],
    ['auth.session.refreshGraceSeconds', -1, 0, 60, 61],
    ['messaging.viewOnce.unopenedDays', 0, 1, 7, 8],
    ['messaging.viewOnce.reportHours', -1, 0, 24, 25],
  ] as const)('%s áp dụng min/max', (key, below, min, max, above) => {
    const { schema } = settingsRegistry[key];
    expect(
      [below, min, max, above].map((value) => schema.safeParse(value).success),
    ).toEqual([false, true, true, false]);
  });

  test('vòng đời R2 dài hơn thời hạn tối đa và cửa sổ dọn nội dung tạm', () => {
    const { rules } = z
      .object({
        rules: z.array(
          z.object({
            enabled: z.boolean(),
            conditions: z.object({ prefix: z.string() }),
            deleteObjectsTransition: z.object({
              condition: z.object({ maxAge: z.int().positive() }),
            }),
          }),
        ),
      })
      .parse(
        JSON.parse(
          readFileSync(
            new URL('../../../ops/r2/lifecycle.json', import.meta.url),
            'utf8',
          ),
        ),
      );
    const ttl = (prefix: string) =>
      rules.find((rule) => rule.enabled && rule.conditions.prefix === prefix)
        ?.deleteObjectsTransition.condition.maxAge;
    const maxOf = (schema: z.ZodType) =>
      z.int().parse(z.toJSONSchema(schema).maximum);
    const maxSweep = maxOf(
      settingsRegistry['retention.ephemeralPurgeHours'].schema,
    );
    const maxStory = maxOf(settingsRegistry['retention.storyHours'].schema);
    const maxPost = Math.max(
      ...Object.values(
        settingsRegistry['content.post.expiryHours'].schema.shape,
      ).map(maxOf),
    );
    const maxOnce =
      24 * maxOf(settingsRegistry['messaging.viewOnce.unopenedDays'].schema) +
      maxOf(settingsRegistry['messaging.viewOnce.reportHours'].schema);
    expect(ttl('ephemeral/2d/')).toBeGreaterThan((maxStory + maxSweep) * 3600);
    expect(ttl('ephemeral/10d/')).toBeGreaterThan(
      (Math.max(maxPost, maxOnce) + maxSweep) * 3600,
    );
  });

  test('kiểm tra thứ tự ngưỡng quét và khoảng chờ', () => {
    const thresholdValues = (sensitive: number | null) => ({
      'media.scanner.sensitiveThreshold': sensitive,
      'media.scanner.restrictedThreshold': 0.85,
    });
    expect(scannerThresholds.safeParse(thresholdValues(null)).success).toBe(
      true,
    );
    expect(scannerThresholds.safeParse(thresholdValues(0.75)).success).toBe(
      true,
    );
    expect(scannerThresholds.safeParse(thresholdValues(0.85)).success).toBe(
      false,
    );
    const { schema } =
      settingsRegistry['content.confession.randomDelayMinutes'];
    expect(schema.safeParse([1, 10]).success).toBe(true);
    expect(schema.safeParse([10, 1]).success).toBe(false);
    expect(schema.safeParse([0, 10]).success).toBe(false);
  });
});
