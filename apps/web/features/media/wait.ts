import type { MediaAsset } from '@/shared/api/media-client';

const pollDelays = [800, 1200, 2000, 3000, 5000, 8000];

/** Chờ Media xử lý xong; dừng khi bị từ chối hoặc hết số lần hỏi. */
export async function waitUntilReady(
  read: (id: string) => Promise<MediaAsset>,
  first: MediaAsset,
  sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)),
) {
  let current = first;
  for (const delay of pollDelays) {
    if (current.state === 'ready' || current.state === 'rejected') break;
    await sleep(delay);
    current = await read(current.id);
  }
  return current;
}
