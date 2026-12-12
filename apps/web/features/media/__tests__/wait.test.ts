import { describe, expect, it, vi } from 'vitest';
import type { MediaAsset } from '@/shared/api/media-client';
import { waitUntilReady } from '../wait';

const asset = (state: MediaAsset['state']): MediaAsset => ({
  id: 'a',
  state,
  scanStatus: 'pending',
  blurhash: null,
  variants: [],
});

describe('waitUntilReady', () => {
  it('hỏi lại tới khi ảnh sẵn sàng', async () => {
    const read = vi
      .fn()
      .mockResolvedValueOnce(asset('queued'))
      .mockResolvedValueOnce(asset('ready'));
    const result = await waitUntilReady(read, asset('queued'), async () => {});
    expect(result.state).toBe('ready');
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('dừng ngay khi ảnh bị từ chối', async () => {
    const read = vi.fn();
    const result = await waitUntilReady(
      read,
      asset('rejected'),
      async () => {},
    );
    expect(result.state).toBe('rejected');
    expect(read).not.toHaveBeenCalled();
  });

  it('trả trạng thái cuối khi hết lượt hỏi', async () => {
    const read = vi.fn().mockResolvedValue(asset('queued'));
    const result = await waitUntilReady(read, asset('queued'), async () => {});
    expect(result.state).toBe('queued');
    expect(read).toHaveBeenCalledTimes(6);
  });
});
