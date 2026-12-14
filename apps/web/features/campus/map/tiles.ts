import type { Viewport } from '@/shared/api/campus-client';

// Cùng công thức Web Mercator với Campus (services/campus/src/infrastructure/pmtiles.ts)
// để ước lượng số ô trước khi gửi; máy chủ vẫn kiểm giới hạn thật.
const maxLatitude = 85.0511287798066;

function tileX(lng: number, z: number) {
  const n = 2 ** z;
  return Math.min(n - 1, Math.max(0, Math.floor(((lng + 180) / 360) * n)));
}

function tileY(lat: number, z: number) {
  const n = 2 ** z;
  const rad =
    (Math.max(-maxLatitude, Math.min(maxLatitude, lat)) * Math.PI) / 180;
  const y = ((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n;
  return Math.min(n - 1, Math.max(0, Math.floor(y)));
}

/** Số ô bản đồ cần tải cho vùng chọn, từ zoom 0 tới `maxZoom`. */
export function estimateTiles(bounds: Viewport, maxZoom: number) {
  let total = 0;
  for (let z = 0; z <= maxZoom; z += 1) {
    const width = tileX(bounds.east, z) - tileX(bounds.west, z) + 1;
    const height = tileY(bounds.south, z) - tileY(bounds.north, z) + 1;
    total += width * height;
  }
  return total;
}

const earthRadiusKm = 6371.0088;

/** Khung vuông quanh một điểm, mỗi cạnh cách tâm `radiusKm`. */
export function boundsAround(lat: number, lng: number, radiusKm: number) {
  const dLat = (radiusKm / earthRadiusKm) * (180 / Math.PI);
  const dLng = dLat / Math.max(Math.cos((lat * Math.PI) / 180), 1e-6);
  const round = (n: number) => Math.round(n * 1e6) / 1e6;
  return {
    west: round(Math.max(-180, lng - dLng)),
    south: round(Math.max(-90, lat - dLat)),
    east: round(Math.min(180, lng + dLng)),
    north: round(Math.min(90, lat + dLat)),
  };
}
