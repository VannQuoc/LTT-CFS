import { mediaClient } from '@/features/auth';
import { createAssetLoader } from './asset-loader';

/** Bộ đọc ảnh dùng chung của web: một hàng đợi cho cả trang. */
export const loadAsset = createAssetLoader({
  assets: (ids) => mediaClient.assets(ids),
  asset: (id) => mediaClient.asset(id),
});
