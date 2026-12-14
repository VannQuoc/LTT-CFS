import { expect, it } from 'vitest';
import { campusBasemap, campusRoutes } from '../src/campus-wire.js';
import { settingsRegistry } from '../src/settings/index.js';

const ready = {
  tilesUrl: 'https://media.example/basemap/ltt-20261214/tiles.pmtiles',
  assetsUrl: 'https://media.example/basemap/ltt-20261214',
  maxZoom: 19,
  focusZoom: 17,
};

it('nền bản đồ chỉ nhận HTTPS, hai URL cùng có hoặc cùng trống', () => {
  expect(campusBasemap.safeParse(ready).success).toBe(true);
  expect(
    campusBasemap.safeParse({ ...ready, tilesUrl: '', assetsUrl: '' }).success,
  ).toBe(true);
  for (const bad of [
    { ...ready, tilesUrl: 'http://media.example/tiles.pmtiles' },
    { ...ready, assetsUrl: 'https://media.example/basemap/' },
    { ...ready, assetsUrl: '' },
    { ...ready, focusZoom: 20 },
  ])
    expect(campusBasemap.safeParse(bad).success).toBe(false);
});

it('mặc định chưa có nền bản đồ, chỉnh được ở cấp nền tảng và trường', () => {
  const definition = settingsRegistry['campus.map.basemap'];
  expect(definition.default).toMatchObject({ tilesUrl: '', assetsUrl: '' });
  expect(definition.scopes).toEqual(['platform', 'school']);
  expect(
    campusRoutes.map.result.safeParse({
      viewport: null,
      categories: [],
      labels: [],
      basemap: ready,
    }).success,
  ).toBe(true);
});
