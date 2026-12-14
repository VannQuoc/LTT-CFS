import { PMTiles } from 'pmtiles';
import type { Source } from 'pmtiles';
import { describe, expect, it } from 'vitest';
import {
  countTiles,
  tileRange,
  tilesIn,
  writePmtiles,
} from '../src/infrastructure/pmtiles.js';

const bounds = { west: 105.75, south: 10.0, east: 105.8, north: 10.05 };

function memory(bytes: Uint8Array): Source {
  return {
    getKey: () => 'memory',
    async getBytes(offset, length) {
      const slice = Uint8Array.prototype.slice.call(
        bytes,
        offset,
        offset + length,
      );
      return { data: slice.buffer };
    },
  };
}

describe('ô bản đồ trong vùng chọn', () => {
  it('tính đúng ô ở zoom thấp và cao', () => {
    expect(tileRange(bounds, 0)).toEqual({
      minX: 0,
      maxX: 0,
      minY: 0,
      maxY: 0,
    });
    // Cần Thơ ở zoom 10: x = floor((105.75 + 180) / 360 * 1024) = 812.
    expect(tileRange(bounds, 10).minX).toBe(812);
    expect(tileRange(bounds, 10).minY).toBeLessThanOrEqual(
      tileRange(bounds, 10).maxY,
    );
    const count = countTiles(bounds, 0, 14);
    expect([...tilesIn(bounds, 0, 14)]).toHaveLength(count);
    expect(countTiles(bounds, 0, 15)).toBeGreaterThan(count);
  });
});

describe('ghi PMTiles v3', () => {
  const text = (value: string) => new TextEncoder().encode(value);
  const tiles = [...tilesIn(bounds, 0, 12)].map((tile, index) => ({
    ...tile,
    // Ô cùng zoom 12 dùng chung nội dung để thử gộp và khử trùng.
    data: text(tile.z === 12 ? 'same' : `tile-${index}`),
  }));

  for (const rootLimit of [undefined, 160]) {
    it(`đọc lại được bằng thư viện pmtiles (giới hạn gốc ${rootLimit ?? 'mặc định'})`, async () => {
      const { bytes, tileCount } = writePmtiles(tiles, {
        bounds,
        minZoom: 0,
        maxZoom: 12,
        tileType: 1,
        metadata: { vector_layers: [{ id: 'roads' }] },
        ...(rootLimit && { rootLimit }),
      });
      expect(tileCount).toBe(tiles.length);
      const archive = new PMTiles(memory(bytes));
      const header = await archive.getHeader();
      expect(header).toMatchObject({
        specVersion: 3,
        minZoom: 0,
        maxZoom: 12,
        clustered: true,
        tileType: 1,
        numAddressedTiles: tiles.length,
        numTileContents: tiles.filter((t) => t.z < 12).length + 1,
      });
      if (rootLimit) expect(header.leafDirectoryLength).toBeGreaterThan(0);
      else expect(header.leafDirectoryLength).toBe(0);
      expect(header.minLon).toBeCloseTo(bounds.west, 6);
      expect(header.maxLat).toBeCloseTo(bounds.north, 6);
      expect(await archive.getMetadata()).toEqual({
        vector_layers: [{ id: 'roads' }],
      });
      for (const tile of tiles) {
        const found = await archive.getZxy(tile.z, tile.x, tile.y);
        expect(new TextDecoder().decode(found!.data)).toBe(
          new TextDecoder().decode(tile.data),
        );
      }
      expect(await archive.getZxy(12, 0, 0)).toBeUndefined();
    });
  }
});
