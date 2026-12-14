import { describe, expect, it, vi } from 'vitest';
import { createMessagingClient } from '../messaging-client';
import { createStoryClient } from '../story-client';

function returning(body: unknown, status = 200) {
  const request = vi.fn<typeof fetch>(async () =>
    Response.json(body, { status }),
  );
  return {
    request,
    stories: createStoryClient(request, () => 'token'),
    messaging: createMessagingClient(request, () => 'token'),
  };
}

const story = {
  id: '01900000-0000-7000-8000-000000000004',
  authorId: '9b01130d-7378-40f0-a74e-d6241fe8e586',
  mediaId: '03d7a8f5-7003-4d46-be27-2aacdf5ca490',
  audience: 'close_friends',
  createdAt: '2026-12-14T00:30:00.000Z',
  expiresAt: '2026-12-15T00:30:00.000Z',
  seen: false,
};

describe('story client', () => {
  it('đọc story của server chưa trả hồ sơ tác giả và loại tệp', async () => {
    const { stories } = returning({ items: [story] });
    const { items } = await stories.byAuthor(story.authorId);
    expect(items[0]!.id).toBe(story.id);
    expect(items[0]!.author).toBeUndefined();
    expect(items[0]!.mediaType).toBeUndefined();
  });

  it('kiểu chữ lạ của bản server mới hơn rơi về kiểu thường', async () => {
    const { stories } = returning({
      ...story,
      overlay: { text: 'Chào', style: 'neon', background: 'glass' },
    });
    const item = await stories.create({
      mediaId: story.mediaId,
      audience: 'everyone',
    });
    expect(item.overlay).toEqual({
      text: 'Chào',
      style: 'normal',
      background: 'none',
    });
  });

  it('lưu bạn thân bằng PUT theo mã tài khoản', async () => {
    const { request, stories } = returning({});
    await stories.setCloseFriends(['a', 'b']);
    const [url, init] = request.mock.calls[0]!;
    expect(url).toBe('/api/v1/stories/close-friends');
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(String(init?.body))).toEqual({ accountIds: ['a', 'b'] });
  });

  it('mở ảnh xem một lần là POST tới đúng tin', async () => {
    const { request, messaging } = returning({ url: 'https://media/x' });
    await messaging.openOnce('c1', 'm1');
    const [url, init] = request.mock.calls[0]!;
    expect(url).toBe(
      '/api/v1/messaging/conversations/c1/messages/m1/open-once',
    );
    expect(init?.method).toBe('POST');
  });
});
