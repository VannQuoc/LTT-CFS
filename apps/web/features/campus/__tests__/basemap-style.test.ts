import { describe, expect, it } from 'vitest';
import { basemapReady, basemapStyle, placesData } from '../map/basemap-style';

const basemap = {
  tilesUrl: 'https://media.example/basemap/ltt-20261214/tiles.pmtiles',
  assetsUrl: 'https://media.example/basemap/ltt-20261214',
  maxZoom: 19,
  focusZoom: 17,
};
const colors = { accent: '#1f6feb', ring: '#ffffff', label: '#111111' };
const place = {
  id: 'p1',
  name: 'Bánh mì cô Ba',
  location: { lat: 10.03, lng: 105.78 },
};

describe('nền bản đồ tự host', () => {
  it('chỉ bật khi có đủ URL tiles và thư mục font, sprite', () => {
    expect(basemapReady(undefined)).toBe(false);
    expect(basemapReady({ ...basemap, tilesUrl: '' })).toBe(false);
    expect(basemapReady({ ...basemap, assetsUrl: '' })).toBe(false);
    expect(basemapReady(basemap)).toBe(true);
  });

  it('mọi URL của style đều trỏ về nguồn admin cấu hình', () => {
    const style = basemapStyle(basemap, false, [place], null, colors);
    const urls = JSON.stringify(style).match(/(?:https?|pmtiles):\/\/[^"]+/gu);
    const own = urls!.filter(
      (url) => !url.startsWith('https://www.openstreetmap.org/copyright'),
    );
    expect(own.length).toBeGreaterThan(0);
    for (const url of own)
      expect(url.replace('pmtiles://', '')).toMatch(
        /^https:\/\/media\.example\/basemap\/ltt-20261214/u,
      );
    expect(style.glyphs).toBe(
      basemap.assetsUrl + '/fonts/{fontstack}/{range}.pbf',
    );
    expect(style.sprite).toBe(basemap.assetsUrl + '/sprites/v4/light');
  });

  it('đổi sprite theo chủ đề, ẩn điểm quan tâm của OSM và vẽ quán lên trên cùng', () => {
    const style = basemapStyle(basemap, true, [place], 'p1', colors);
    expect(style.sprite).toBe(basemap.assetsUrl + '/sprites/v4/dark');
    const ids = style.layers.map((layer) => layer.id);
    expect(ids).not.toContain('pois');
    expect(ids.slice(-2)).toEqual(['places-dot', 'places-label']);
  });

  it('đưa quán thành điểm GeoJSON theo thứ tự kinh độ, vĩ độ', () => {
    expect(placesData([place]).features[0]).toMatchObject({
      id: 'p1',
      properties: { id: 'p1', name: 'Bánh mì cô Ba' },
      geometry: { type: 'Point', coordinates: [105.78, 10.03] },
    });
  });
});
