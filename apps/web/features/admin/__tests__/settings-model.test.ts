import {
  adminSettingMetadata,
  configSections,
  featureSections,
} from '@ltt/contracts';
import type { SettingDefinition } from '@ltt/contracts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { JsonSchema, RegistryItem } from '../api/settings-client';
import {
  buildSections,
  categoryOf,
  groupLabelOf,
  matchesQuery,
} from '../model/catalog';
import { applyDraft, toChanges } from '../model/draft';
import { describeValue, fieldKind, validate } from '../model/schema';

const definitions = [...configSections, ...featureSections].flatMap((section) =>
  Object.entries<SettingDefinition>(section.entries).map(([key, setting]) => ({
    key,
    section,
    setting,
    schema: z.toJSONSchema(setting.schema, {
      io: 'input',
      unrepresentable: 'any',
    }) as JsonSchema,
  })),
);

function item(overrides: Partial<RegistryItem> = {}): RegistryItem {
  return {
    key: 'content.post.maxLength',
    section: 'content',
    sectionLabel: 'Bài viết và confession',
    layer: 'config',
    label: 'Độ dài bài viết',
    description: 'Số ký tự tối đa mỗi bài viết.',
    schema: { type: 'integer', minimum: 1, maximum: 5000 },
    default: 2000,
    scopes: ['platform'],
    readers: ['content'],
    canEdit: true,
    apply: 'live',
    risk: 'normal',
    lockable: false,
    missingRequirements: [],
    version: 0,
    override: { deleted: true },
    effective: 2000,
    source: 'default',
    lockedBy: null,
    ...overrides,
  };
}

describe('registry thật', () => {
  it('mọi khoá có điều khiển riêng, không phải rơi về ô JSON', () => {
    const fallback = definitions
      .filter(({ schema }) => fieldKind(schema).kind === 'json')
      .map(({ key }) => key);
    expect(fallback).toEqual([]);
  });

  it('giá trị mặc định của mọi khoá qua được kiểm tra phía client', () => {
    const failing = definitions
      .filter(
        ({ schema, setting }) => validate(schema, setting.default) !== null,
      )
      .map(({ key }) => key);
    expect(failing).toEqual([]);
  });

  it('mọi mục đều có nhóm lớn và mọi nhóm con đều có nhãn tiếng Việt', () => {
    // Đi đúng đường dữ liệu thật: metadata do service settings gửi trong
    // /registry (T16a), qua schema client, rồi mới xếp cây. Nhãn nhóm con lấy
    // từ server nên khoá mới của backend không làm hỏng test này nữa.
    const served = definitions.map(({ key, section, setting }) => {
      const meta = adminSettingMetadata(section.id, key, setting);
      return {
        key,
        section: section.id,
        category: meta.category,
        group: meta.group === 'general' ? '' : meta.group,
        groupLabel: meta.groupLabel,
      };
    });
    expect(
      served
        .filter((item) => categoryOf(item) === 'other')
        .map(({ key }) => key),
    ).toEqual([]);
    expect(
      served
        .filter((item) => groupLabelOf(item) === 'Khác')
        .map(({ key }) => key),
    ).toEqual([]);
  });
});

describe('xếp cây và tìm kiếm', () => {
  it('ưu tiên nhóm con và nhóm lớn do server gửi', () => {
    const custom = item({
      group: 'limits',
      groupLabel: 'Giới hạn',
      category: 'system',
    });
    expect(groupLabelOf(custom)).toBe('Giới hạn');
    expect(categoryOf(custom)).toBe('system');
  });

  it('đặt công tắc trước thông số trong cùng nhóm con', () => {
    const [section] = buildSections([
      item({ key: 'content.post.maxLength' }),
      item({ key: 'content.post.enabled', layer: 'feature', label: 'Zed' }),
    ]);
    expect(section!.groups[0]!.items.map(({ key }) => key)).toEqual([
      'content.post.enabled',
      'content.post.maxLength',
    ]);
  });

  it('tìm không phân biệt dấu', () => {
    expect(matchesQuery(item(), 'do dai bai')).toBe(true);
    expect(matchesQuery(item(), 'mật khẩu')).toBe(false);
  });
});

describe('kiểm tra giá trị', () => {
  it('báo khoảng hợp lệ của số', () => {
    const schema: JsonSchema = { type: 'integer', minimum: 1, maximum: 10 };
    expect(validate(schema, 0)).toBe('Nhỏ nhất là 1.');
    expect(validate(schema, 1.5)).toBe('Nhập số nguyên.');
    expect(validate(schema, 5)).toBeNull();
  });

  it('nhận null cho khoá có thể tắt', () => {
    const schema: JsonSchema = {
      anyOf: [{ type: 'number', minimum: 0, maximum: 0.99 }, { type: 'null' }],
    };
    expect(fieldKind(schema).kind).toBe('nullable');
    expect(validate(schema, null)).toBeNull();
    expect(validate(schema, 2)).not.toBeNull();
  });

  it('viết giá trị thành chữ', () => {
    expect(describeValue(true)).toBe('Bật');
    expect(describeValue(2000, 'ký tự')).toBe('2.000 ký tự');
    expect(describeValue({ maxRequests: 5, windowSeconds: 60 })).toBe(
      'Số yêu cầu tối đa: 5 · Trong khoảng (giây): 60',
    );
  });
});

describe('bản nháp', () => {
  it('bỏ bản nháp khi quay về đúng giá trị đang lưu', () => {
    const setting = item();
    let drafts = applyDraft({}, setting, {
      kind: 'set',
      value: 3000,
      locked: false,
    });
    expect(Object.keys(drafts)).toEqual([setting.key]);
    drafts = applyDraft(drafts, setting, {
      kind: 'set',
      value: 2000,
      locked: false,
    });
    expect(drafts).toEqual({});
  });

  it('tạo thao tác xoá ghi đè và gửi khoá chỉ khi khoá được', () => {
    const own = item({
      version: 3,
      override: { value: 1500, locked: false },
      effective: 1500,
    });
    const lockable = item({ key: 'a.b.c', lockable: true });
    const drafts = applyDraft(
      applyDraft({}, own, { kind: 'reset' }),
      lockable,
      { kind: 'set', value: 10, locked: true },
    );
    expect(toChanges([own, lockable], drafts)).toEqual([
      { key: own.key, version: 3, mutation: { action: 'delete' } },
      {
        key: 'a.b.c',
        version: 0,
        mutation: { action: 'set', value: 10, locked: true },
      },
    ]);
  });
});

describe('điều khiển cho kiểu lồng nhau', () => {
  const byKey = new Map(definitions.map((entry) => [entry.key, entry]));

  it('tên miền theo mạng xã hội là bản ghi theo khoá có danh sách', () => {
    const { schema } = byKey.get('profile.socialLinks.hosts')!;
    const kind = fieldKind(schema);
    expect(kind.kind).toBe('record');
    if (kind.kind !== 'record') return;
    expect(kind.keys).toContain('facebook');
    expect(fieldKind(kind.value).kind).toBe('list');
    expect(validate(schema, { facebook: ['facebook.com'] })).toBeNull();
    expect(validate(schema, { myspace: ['myspace.com'] })).not.toBeNull();
    expect(validate(schema, { facebook: ['Facebook.com'] })).not.toBeNull();
  });

  it('quy tắc cộng đồng là danh sách đối tượng, thiếu trường thì báo lỗi', () => {
    const { schema } = byKey.get('moderation.rules')!;
    const kind = fieldKind(schema);
    expect(kind.kind).toBe('objectList');
    const rule = {
      id: 'spam',
      title: 'Spam',
      description: 'Quảng cáo lặp lại.',
      order: 0,
      active: true,
    };
    expect(validate(schema, [rule])).toBeNull();
    expect(validate(schema, [{ ...rule, title: '' }])).not.toBeNull();
    expect(validate(schema, [{ ...rule, extra: 1 }])).not.toBeNull();
  });
});
