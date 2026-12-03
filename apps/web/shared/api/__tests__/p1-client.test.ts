import { describe, expect, it, vi } from 'vitest';
import { createP1Client, P1Error } from '../p1-client';

const post = {
  id: '01948800-0000-7000-8000-000000000011',
  body: 'Chuyện ở trường',
  createdAt: '2026-12-03T08:00:00Z',
  anonymous: true,
  mine: true,
  author: { id: 'private-author', displayName: 'Tên cần ẩn' },
  authorId: 'private-author',
};

describe('Client lát cắt P1', () => {
  it('gửi token hiện tại và mã hoá cursor khi tải trang tiếp theo', async () => {
    let token = 'first';
    const request = vi.fn<typeof fetch>(async () =>
      Response.json({ items: [], nextCursor: 'next' }),
    );
    const client = createP1Client(request, () => token);

    await client.feed();
    token = 'new';
    const signal = new AbortController().signal;
    await expect(client.feed('a+b/=', signal)).resolves.toEqual({
      items: [],
      nextCursor: 'next',
    });
    const [path, init] = request.mock.calls[1]!;
    expect(path).toBe('/api/content/feed?cursor=a%2Bb%2F%3D');
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer new');
    expect(init).toMatchObject({
      cache: 'no-store',
      credentials: 'omit',
      signal,
    });
  });

  it('bỏ thông tin tác giả của confession ở bảng tin và cả phía quản trị', async () => {
    const client = createP1Client(
      async () =>
        Response.json({
          items: [{ ...post, status: 'hidden' }],
          nextCursor: null,
        }),
      () => 'token',
    );

    const feed = await client.feed();
    const admin = await client.adminPosts('hidden');
    expect(feed.items[0]).toMatchObject({ author: null, mine: true });
    expect(admin.items[0]).toMatchObject({ author: null, status: 'hidden' });
    expect(JSON.stringify([feed, admin])).not.toContain('private-author');
  });

  it('gửi đúng body và nhận bài đã tạo với danh tính ẩn', async () => {
    const request = vi.fn<typeof fetch>(async () =>
      Response.json(post, { status: 201 }),
    );
    const client = createP1Client(request, () => 'token');
    await expect(
      client.createPost({ body: post.body, anonymous: true }),
    ).resolves.toMatchObject({ author: null });
    expect(request).toHaveBeenCalledWith(
      '/api/content/posts',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ body: post.body, anonymous: true }),
      }),
    );
  });

  it('gọi đúng tuyến xoá, ẩn, khôi phục và thu hồi phiên, đọc phản hồi 204', async () => {
    const request = vi.fn<typeof fetch>(
      async () => new Response(null, { status: 204 }),
    );
    const client = createP1Client(request, () => 'token');
    await client.deletePost('a/b');
    await client.setPostStatus('p', 'hidden');
    await client.setPostStatus('p', 'visible');
    await client.revokeSessions('u');
    expect(
      request.mock.calls.map(([path, init]) => [path, init?.method]),
    ).toEqual([
      ['/api/content/posts/a%2Fb', 'DELETE'],
      ['/api/admin/posts/p/hide', 'POST'],
      ['/api/admin/posts/p/restore', 'POST'],
      ['/api/admin/users/u/revoke-sessions', 'POST'],
    ]);
  });

  it('gửi từ khoá tìm kiếm trong tham số q', async () => {
    const request = vi.fn<typeof fetch>(async () =>
      Response.json({ items: [], nextCursor: null }),
    );
    await createP1Client(request, () => 'token').adminUsers('Hà & An');
    expect(request.mock.calls[0]?.[0]).toBe(
      '/api/admin/users?q=H%C3%A0+%26+An',
    );
  });

  it('từ chối khi thiếu token hoặc phản hồi quyền không hợp lệ', async () => {
    const request = vi.fn<typeof fetch>(async () =>
      Response.json({ systemAdmin: 'true' }),
    );
    await expect(
      createP1Client(request, () => undefined).me(),
    ).rejects.toMatchObject({ status: 401 });
    expect(request).not.toHaveBeenCalled();
    await expect(
      createP1Client(request, () => 'token').me(),
    ).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('giữ trạng thái và mã lỗi API để hiện lỗi xác thực lại', async () => {
    const client = createP1Client(
      async () => Response.json({ code: 'reauth_required' }, { status: 403 }),
      () => 'token',
    );
    await expect(client.stats()).rejects.toBeInstanceOf(P1Error);
    await expect(client.stats()).rejects.toMatchObject({
      status: 403,
      code: 'reauth_required',
    });
  });
});
