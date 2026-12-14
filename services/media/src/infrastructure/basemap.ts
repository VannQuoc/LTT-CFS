import type { ObjectStore } from '@ltt/object-store';
import type { z } from 'zod';
import type {
  mediaBasemapDeleteInput,
  mediaBasemapUploadInput,
} from '@ltt/contracts';
import { MediaError } from './pg-media.js';

type Store = Pick<ObjectStore, 'presignPut' | 'listKeys' | 'deleteObject'>;

/** Thư mục của một bản nền bản đồ trong bucket công khai. */
export function basemapPrefix(schoolId: string, buildId: string) {
  return `basemap/${schoolId.toLowerCase()}/${buildId.toLowerCase()}/`;
}

/**
 * Nền bản đồ do Campus tạo. Media chỉ cấp URL PUT có hạn cho đúng thư mục của
 * bản dựng (không ghi đè file đã có, nhờ `If-None-Match: *`) và xoá thư mục đó;
 * dữ liệu bản đồ không đi qua Media.
 */
export function basemapStorage(
  store: Store,
  publicOrigin: string,
  settings: { uploadSeconds(): number; maxFileBytes(): number },
) {
  return {
    async uploads(input: z.output<typeof mediaBasemapUploadInput>) {
      const max = settings.maxFileBytes();
      if (input.files.some((file) => file.bytes > max))
        throw new MediaError('p1.invalid_request');
      const prefix = basemapPrefix(input.schoolId, input.buildId);
      const seconds = settings.uploadSeconds();
      const uploads = await Promise.all(
        input.files.map(async (file) => ({
          path: file.path,
          url: await store.presignPut(
            prefix + file.path,
            file.bytes,
            file.contentType,
            seconds,
          ),
        })),
      );
      return {
        baseUrl: new URL(prefix.slice(0, -1), publicOrigin + '/').href,
        uploads,
      };
    },
    async remove(input: z.output<typeof mediaBasemapDeleteInput>) {
      const prefix = basemapPrefix(input.schoolId, input.buildId);
      for await (const key of store.listKeys(prefix))
        if (key.startsWith(prefix)) await store.deleteObject(key);
      return { accepted: true };
    },
  };
}
export type BasemapStorage = ReturnType<typeof basemapStorage>;
