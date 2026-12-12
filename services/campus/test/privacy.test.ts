import { expect, it } from 'vitest';
import {
  campusPlaceSearch,
  campusPlaceScoreScale,
  campusRoutes,
  internalRoutes,
  settingsRegistry,
} from '@ltt/contracts';
import {
  validScores,
  publicationTime,
  publicTime,
} from '../src/domain/privacy.js';

it('làm tròn thời gian và tôn trọng khoảng trì hoãn của trường', () => {
  const time = new Date('2026-12-07T12:34:56.789Z');
  expect(publicTime(time, 60)).toBe('2026-12-07T12:00:00.000Z');
  expect(publicationTime(time, 0)).toEqual(time);
  expect(publicationTime(time, 1).getTime() - time.getTime()).toBe(60_000);
});

it('công bố được thang điểm quán từ cấu hình và giới hạn độ chính xác', () => {
  const scope = {
    ...settingsRegistry['campus.review.scale'].default,
    ...settingsRegistry['campus.places.ratingPolicy'].default,
  };
  expect(campusPlaceScoreScale.parse(scope)).toEqual({
    min: 1,
    max: 5,
    step: 1,
    aggregate: 'arithmetic_mean',
    rounding: 'half_up',
    decimals: 2,
    minReviewCount: 1,
  });
  expect(
    campusPlaceScoreScale.safeParse({ ...scope, decimals: 4 }).success,
  ).toBe(false);
});

it('chỉ nhận bộ tiêu chí nguyên trong thang điểm khai báo', () => {
  expect(validScores({ clarity: 4 }, ['clarity'], { min: 1, max: 5 })).toBe(
    true,
  );
  for (const scores of [
    { clarity: 4.5 },
    { clarity: 6 },
    { different: 4 },
    { clarity: 4, extra: 1 },
  ])
    expect(validScores(scores, ['clarity'], { min: 1, max: 5 })).toBe(false);
});

it('điểm khoảng cách chỉ đi trong thân yêu cầu và mọi tuyến đều có cờ quyền', () => {
  const point = { lat: 10, lng: 105, meters: 200 };
  expect(campusPlaceSearch.parse({ near: point })).toEqual({ near: point });
  expect(
    campusPlaceSearch.safeParse({ minPrice: 30, maxPrice: 20 }).success,
  ).toBe(false);
  expect(campusRoutes.searchPlaces.method).toBe('POST');
  expect(
    campusRoutes.searchPlaces.query.safeParse({ near: point }).success,
  ).toBe(false);
  for (const route of Object.values(campusRoutes)) {
    expect(route.permission).toBeTruthy();
    expect(internalRoutes.allows('campus', route, 'gateway')).toBe(true);
  }
});
