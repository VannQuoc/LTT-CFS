import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { zxyToTileId } from 'pmtiles';

export type Bounds = {
  west: number;
  south: number;
  east: number;
  north: number;
};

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

/** Khoảng ô (x, y) phủ vùng chọn ở mức zoom `z`, gồm cả hai đầu. */
export function tileRange(bounds: Bounds, z: number) {
  return {
    minX: tileX(bounds.west, z),
    maxX: tileX(bounds.east, z),
    minY: tileY(bounds.north, z),
    maxY: tileY(bounds.south, z),
  };
}

/** Số ô cần tải cho vùng chọn từ `minZoom` tới `maxZoom`. */
export function countTiles(bounds: Bounds, minZoom: number, maxZoom: number) {
  let total = 0;
  for (let z = minZoom; z <= maxZoom; z += 1) {
    const r = tileRange(bounds, z);
    total += (r.maxX - r.minX + 1) * (r.maxY - r.minY + 1);
  }
  return total;
}

/** Liệt kê ô theo thứ tự zoom tăng dần. */
export function* tilesIn(bounds: Bounds, minZoom: number, maxZoom: number) {
  for (let z = minZoom; z <= maxZoom; z += 1) {
    const r = tileRange(bounds, z);
    for (let x = r.minX; x <= r.maxX; x += 1)
      for (let y = r.minY; y <= r.maxY; y += 1) yield { z, x, y };
  }
}

type Entry = {
  tileId: number;
  offset: number;
  length: number;
  runLength: number;
};

function varint(out: number[], value: number) {
  let rest = value;
  while (rest >= 0x80) {
    out.push((rest % 0x80) | 0x80);
    rest = Math.floor(rest / 0x80);
  }
  out.push(rest);
}

/** Thư mục PMTiles v3: mã hoá varint theo cột rồi nén gzip. */
function directory(entries: readonly Entry[]) {
  const out: number[] = [];
  varint(out, entries.length);
  let last = 0;
  for (const entry of entries) {
    varint(out, entry.tileId - last);
    last = entry.tileId;
  }
  for (const entry of entries) varint(out, entry.runLength);
  for (const entry of entries) varint(out, entry.length);
  entries.forEach((entry, index) => {
    const previous = entries[index - 1];
    varint(
      out,
      previous && entry.offset === previous.offset + previous.length
        ? 0
        : entry.offset + 1,
    );
  });
  return gzipSync(Uint8Array.from(out));
}

const headerBytes = 127;

/**
 * Chia thư mục gốc thành thư mục lá khi thư mục gốc vượt giới hạn 16 KiB của
 * đặc tả (cùng cách go-pmtiles làm: tăng dần cỡ lá tới khi gốc vừa).
 */
function directories(entries: readonly Entry[], rootLimit: number) {
  const root = directory(entries);
  if (root.length <= rootLimit) return { root, leaves: new Uint8Array() };
  for (let size = 4096; ; size = Math.ceil(size * 1.2)) {
    const leaves: Uint8Array[] = [];
    const roots: Entry[] = [];
    let offset = 0;
    for (let start = 0; start < entries.length; start += size) {
      const chunk = entries.slice(start, start + size);
      const leaf = directory(chunk);
      roots.push({
        tileId: chunk[0]!.tileId,
        offset,
        length: leaf.length,
        runLength: 0,
      });
      leaves.push(leaf);
      offset += leaf.length;
    }
    const next = directory(roots);
    if (next.length <= rootLimit)
      return { root: next, leaves: Buffer.concat(leaves) };
  }
}

export type ArchiveTile = { z: number; x: number; y: number; data: Uint8Array };

/**
 * Ghi một file PMTiles v3 từ các ô vector đã giải nén. Ô được nén gzip, sắp
 * theo TileID (clustered), ô trùng nội dung chỉ lưu một lần và ô liền nhau
 * trùng nội dung gộp thành một dòng (run length).
 */
export function writePmtiles(
  tiles: readonly ArchiveTile[],
  options: {
    bounds: Bounds;
    minZoom: number;
    maxZoom: number;
    tileType: number;
    metadata: unknown;
    rootLimit?: number;
  },
) {
  const sorted = tiles
    .map((tile) => ({ id: zxyToTileId(tile.z, tile.x, tile.y), tile }))
    .sort((a, b) => a.id - b.id);
  const seen = new Map<string, { offset: number; length: number }>();
  const chunks: Uint8Array[] = [];
  const entries: Entry[] = [];
  let dataLength = 0;
  for (const { id, tile } of sorted) {
    const hash = createHash('sha256').update(tile.data).digest('hex');
    let place = seen.get(hash);
    if (!place) {
      const body = gzipSync(tile.data);
      place = { offset: dataLength, length: body.length };
      seen.set(hash, place);
      chunks.push(body);
      dataLength += body.length;
    }
    const last = entries.at(-1);
    if (
      last &&
      last.offset === place.offset &&
      last.tileId + last.runLength === id
    )
      last.runLength += 1;
    else entries.push({ tileId: id, ...place, runLength: 1 });
  }
  const { root, leaves } = directories(
    entries,
    (options.rootLimit ?? 16_384) - headerBytes,
  );
  const metadata = gzipSync(JSON.stringify(options.metadata ?? {}));
  const rootOffset = headerBytes;
  const metadataOffset = rootOffset + root.length;
  const leavesOffset = metadataOffset + metadata.length;
  const dataOffset = leavesOffset + leaves.length;
  const header = new DataView(new ArrayBuffer(headerBytes));
  [...'PMTiles'].forEach((char, index) =>
    header.setUint8(index, char.charCodeAt(0)),
  );
  header.setUint8(7, 3);
  const u64 = (at: number, value: number) =>
    header.setBigUint64(at, BigInt(value), true);
  u64(8, rootOffset);
  u64(16, root.length);
  u64(24, metadataOffset);
  u64(32, metadata.length);
  u64(40, leavesOffset);
  u64(48, leaves.length);
  u64(56, dataOffset);
  u64(64, dataLength);
  u64(
    72,
    entries.reduce((sum, entry) => sum + entry.runLength, 0),
  );
  u64(80, entries.length);
  u64(88, seen.size);
  header.setUint8(96, 1);
  header.setUint8(97, 2);
  header.setUint8(98, 2);
  header.setUint8(99, options.tileType);
  header.setUint8(100, options.minZoom);
  header.setUint8(101, options.maxZoom);
  const e7 = (value: number) => Math.round(value * 1e7);
  const { west, south, east, north } = options.bounds;
  header.setInt32(102, e7(west), true);
  header.setInt32(106, e7(south), true);
  header.setInt32(110, e7(east), true);
  header.setInt32(114, e7(north), true);
  header.setUint8(118, options.maxZoom);
  header.setInt32(119, e7((west + east) / 2), true);
  header.setInt32(123, e7((south + north) / 2), true);
  return {
    bytes: Buffer.concat([
      new Uint8Array(header.buffer),
      root,
      metadata,
      leaves,
      ...chunks,
    ]),
    tileCount: entries.reduce((sum, entry) => sum + entry.runLength, 0),
  };
}
