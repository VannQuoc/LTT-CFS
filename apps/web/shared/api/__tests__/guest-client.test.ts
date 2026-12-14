import { describe, expect, it, vi } from 'vitest';
import { createGuestClient } from '../guest-client';
import type { P1Error } from '../p1-client';
import { isLocked } from '../user-settings-client';

const token = 'KCnOBHD5eJ72FERTg6ix94cPTkFDCw_uGJ7elQsct0A';

function guestReturning(body: unknown, status = 200) {
  const request = vi.fn<typeof fetch>(async () =>
    Response.json(body, { status }),
  );
  return { request, client: createGuestClient(request) };
}

describe('guest client', () => {
  it('đọc link khách không gửi token hay cookie', async () => {
    const { request, client } = guestReturning({
      kind: 'place',
      item: {
        id: 'p1',
        name: 'Trà tắc',
        hours: '14:00–21:00',
        priceMin: 10_000,
        priceMax: 20_000,
        rating: 4.8,
        reviewCount: 18,
      },
    });
    await client.resolve(token);
    const [url, init] = request.mock.calls[0]!;
    expect(url).toBe('/api/community/guest-shares/' + token);
    expect(init?.credentials).toBe('omit');
    expect(new Headers(init?.headers).has('authorization')).toBe(false);
  });

  it('confession không bao giờ giữ tác giả dù server gửi nhầm', async () => {
    const { client } = guestReturning({
      kind: 'post',
      item: {
        id: '0345dc14-54e6-40b8-9400-647ab5c1e660',
        body: 'Cảm ơn câu lạc bộ.',
        author: { id: 'a1', displayName: 'Lan' },
        confessionNumber: 12,
      },
    });
    const preview = await client.resolve(token);
    expect(preview.kind === 'post' && preview.item.author).toBeNull();
  });

  it('bài trong hồ sơ cũng mất tác giả nếu là confession', async () => {
    const { client } = guestReturning({
      kind: 'profile',
      item: {
        id: 'u1',
        type: 'personal',
        handle: 'minh.anh',
        displayName: 'Minh Anh',
        bio: '',
        schoolId: null,
      },
      posts: [
        {
          id: 'c1',
          body: 'x',
          author: { id: 'u1', displayName: 'Minh Anh' },
          confessionNumber: 3,
        },
      ],
    });
    const preview = await client.resolve(token);
    expect(preview.kind === 'profile' && preview.posts[0]!.author).toBeNull();
  });

  it('link hết hạn trả lỗi 404', async () => {
    const { client } = guestReturning({ code: 'p1.not_found' }, 404);
    await expect(client.resolve(token)).rejects.toMatchObject({
      status: 404,
    } satisfies Partial<P1Error>);
  });
});

describe('isLocked', () => {
  const base = { version: 1, values: {}, effective: {} };
  it('nhận cả mảng khoá lẫn bản đồ khoá', () => {
    expect(isLocked({ ...base, lockedBy: ['a'] }, 'a')).toBe(true);
    expect(isLocked({ ...base, lockedBy: { a: 'school' } }, 'a')).toBe(true);
    expect(isLocked({ ...base, lockedBy: { a: null } }, 'a')).toBe(false);
    expect(isLocked(base, 'a')).toBe(false);
  });
});
