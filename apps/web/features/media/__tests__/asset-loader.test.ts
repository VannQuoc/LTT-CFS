import { describe, expect, it, vi } from 'vitest';
import type { MediaAsset } from '@/shared/api/media-client';
import { P1Error } from '../../../shared/api/p1-client';
import { createAssetLoader } from '../asset-loader';

const ready = (id: string): MediaAsset => ({
  id,
  state: 'ready',
  scanStatus: 'clean',
  blurhash: null,
  variants: [{ width: 720, height: 540, url: 'https://x.test/' + id }],
});

function setup() {
  const assets = vi.fn();
  const asset = vi.fn(async (id: string) => ready(id));
  return { assets, asset, load: createAssetLoader({ assets, asset }) };
}

describe('createAssetLoader', () => {
  it('gom các ảnh trong cùng nhịp thành một lần gọi theo lô', async () => {
    const { assets, asset, load } = setup();
    assets.mockResolvedValue({ items: [ready('a'), ready('b')] });
    const result = await Promise.all([load('a'), load('b'), load('a')]);
    expect(assets).toHaveBeenCalledTimes(1);
    expect(assets).toHaveBeenCalledWith(['a', 'b']);
    expect(asset).not.toHaveBeenCalled();
    expect(result.map((item) => item.id)).toEqual(['a', 'b', 'a']);
  });

  it('ảnh bị bỏ qua trong kết quả thì báo không xem được', async () => {
    const { assets, load } = setup();
    assets.mockResolvedValue({ items: [ready('a')] });
    const [found, missing] = await Promise.allSettled([load('a'), load('x')]);
    expect(found.status).toBe('fulfilled');
    expect(missing.status).toBe('rejected');
  });

  it('server chưa có API theo lô thì đọc lẻ cho cả phiên', async () => {
    const { assets, asset, load } = setup();
    assets.mockRejectedValue(new P1Error(404, 'p1.not_found'));
    expect((await load('a')).id).toBe('a');
    expect((await load('b')).id).toBe('b');
    expect(assets).toHaveBeenCalledTimes(1);
    expect(asset).toHaveBeenCalledTimes(2);
  });

  it('lỗi mạng không quay về đọc lẻ mà báo lỗi', async () => {
    const { assets, asset, load } = setup();
    assets.mockRejectedValue(new P1Error(503, 'unavailable'));
    await expect(load('a')).rejects.toBeInstanceOf(P1Error);
    expect(asset).not.toHaveBeenCalled();
  });
});
