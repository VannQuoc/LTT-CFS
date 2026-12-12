import { describe, expect, it, vi } from 'vitest';
import { createCampusClient } from '../campus-client';

const school = '01948800-0000-7000-8000-00000000a001';
const review = {
  id: '01948800-0000-4000-8000-000000000201',
  version: 1,
  scores: { clarity: 5 },
  body: 'Dạy dễ hiểu.',
  publishedAt: '2026-12-08T09:00:00Z',
};

function clientReturning(body: unknown) {
  const request = vi.fn<typeof fetch>(async () => Response.json(body));
  return { request, client: createCampusClient(request, () => 'token') };
}

describe('campus client', () => {
  it('đánh giá ẩn danh không giữ tên hay mã người viết dù server gửi nhầm', async () => {
    const { client } = clientReturning({
      ...review,
      anonymous: true,
      mine: true,
      authorId: '01948800-0000-4000-8000-000000000999',
      reviewerDisplayName: 'Lan',
    });
    const result = await client.reviewTeacher(school, 't', {
      anonymous: true,
      scores: { clarity: 5 },
      body: 'x',
    });
    expect(result).not.toHaveProperty('authorId');
    expect(result).not.toHaveProperty('reviewerDisplayName');
    expect(result.mine).toBe(true);
  });

  it('đánh giá công khai giữ tên hiển thị, bỏ mã người viết', async () => {
    const { client } = clientReturning({
      ...review,
      anonymous: false,
      authorId: '01948800-0000-4000-8000-000000000999',
      reviewerDisplayName: 'Lan',
    });
    const result = await client.reviewTeacher(school, 't', {
      anonymous: false,
      scores: { clarity: 5 },
      body: 'x',
    });
    expect(result).not.toHaveProperty('authorId');
    expect(result).toHaveProperty('reviewerDisplayName', 'Lan');
  });

  it('gửi vị trí trong thân yêu cầu, không đưa lên URL', async () => {
    const { client, request } = clientReturning([]);
    await client.searchPlaces(school, {
      near: { lat: 10.03, lng: 105.78, meters: 1500 },
    });
    const [url, init] = request.mock.calls[0]!;
    expect(String(url)).toBe('/api/v1/campus/' + school + '/places/search');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      near: { lat: 10.03, lng: 105.78, meters: 1500 },
    });
  });
});
