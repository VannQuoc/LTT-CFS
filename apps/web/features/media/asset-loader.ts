import type { MediaAsset } from '../../shared/api/media-client';
import { P1Error } from '../../shared/api/p1-client';

/** Mặc định của `media.api.assetBatchLimit`; server có thể đặt cao hơn. */
const batchSize = 20;

type Waiter = {
  resolve: (asset: MediaAsset) => void;
  reject: (error: unknown) => void;
};
type AssetReader = {
  assets: (ids: readonly string[]) => Promise<{ items: MediaAsset[] }>;
  asset: (id: string) => Promise<MediaAsset>;
};

/**
 * Bộ đọc ảnh gom mọi lời gọi trong cùng một nhịp thành một yêu cầu theo lô (Media A3),
 * để bảng tin nhiều ảnh không gọi Media từng ảnh một. Server cũ chưa có API theo lô
 * (404/400) thì quay về đọc lẻ cho cả phiên; 401 (trang khách) đọc lẻ ảnh công khai.
 */
export function createAssetLoader(client: AssetReader) {
  let queue = new Map<string, Waiter[]>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let batchUnsupported = false;

  function single(id: string, waiters: Waiter[]) {
    client.asset(id).then(
      (asset) => waiters.forEach((waiter) => waiter.resolve(asset)),
      (cause) => waiters.forEach((waiter) => waiter.reject(cause)),
    );
  }

  async function run(chunk: string[], pending: Map<string, Waiter[]>) {
    if (batchUnsupported) {
      for (const id of chunk) single(id, pending.get(id) ?? []);
      return;
    }
    try {
      const { items } = await client.assets(chunk);
      const found = new Map(items.map((item) => [item.id, item]));
      for (const id of chunk) {
        const asset = found.get(id);
        for (const waiter of pending.get(id) ?? [])
          if (asset) waiter.resolve(asset);
          else waiter.reject(new P1Error(404, 'not_found'));
      }
    } catch (error) {
      const status = error instanceof P1Error ? error.status : 0;
      if (status === 400 || status === 404) batchUnsupported = true;
      for (const id of chunk) {
        const waiters = pending.get(id) ?? [];
        if ([400, 401, 404].includes(status)) single(id, waiters);
        else waiters.forEach((waiter) => waiter.reject(error));
      }
    }
  }

  function flush() {
    timer = null;
    const pending = queue;
    queue = new Map();
    const ids = [...pending.keys()];
    for (let start = 0; start < ids.length; start += batchSize)
      void run(ids.slice(start, start + batchSize), pending);
  }

  return function loadAsset(id: string): Promise<MediaAsset> {
    return new Promise((resolve, reject) => {
      const waiters = queue.get(id) ?? [];
      waiters.push({ resolve, reject });
      queue.set(id, waiters);
      timer ??= setTimeout(flush, 0);
    });
  };
}
