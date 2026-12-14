import { z } from 'zod';
import {
  campusBasemap,
  campusBasemapBuildConfig,
  campusPlaceScorePolicy,
} from '../campus-wire.js';
import { campusReviewerNamesBatchSize } from '../community-wire.js';
import {
  config,
  defineConfigSection,
  defineFeatureSection,
  toggle,
} from './registry.js';

const positive = z.int().positive();
const school = { scopes: ['platform', 'school'] as const };
export const campusConfig = defineConfigSection(
  'campus',
  'Tiện ích học đường',
  {
    'campus.crawl.intervalMinutes': config(
      positive,
      30,
      'Chu kỳ crawl',
      'Khoảng cách giữa hai lần đọc tin trường.',
      ['campus'],
      { unit: 'phút' },
    ),
    'campus.review.nameBatchSize': config(
      z.int().min(1).max(campusReviewerNamesBatchSize),
      campusReviewerNamesBatchSize,
      'Cỡ lô tra tên đánh giá',
      'Số tác giả công khai tối đa mỗi lượt tra tại Community.',
      ['campus'],
    ),
    'campus.review.criteria': config(
      z
        .array(z.string().regex(/^[a-z][a-zA-Z0-9]*$/u))
        .min(1)
        .refine((values) => new Set(values).size === values.length),
      ['clarity', 'support', 'fairness'],
      'Tiêu chí đánh giá',
      'Các tiêu chí chấm giáo viên.',
      ['campus'],
      school,
    ),
    'campus.review.scale': config(
      z
        .strictObject({ min: z.int().nonnegative(), max: positive })
        .refine((s) => s.min < s.max),
      { min: 1, max: 5 },
      'Thang điểm',
      'Thang điểm đánh giá giáo viên và quán.',
      ['campus'],
      school,
    ),
    'campus.review.anonymity': config(
      z.strictObject({ roundMinutes: positive, maxDelayMinutes: positive }),
      { roundMinutes: 60, maxDelayMinutes: 10 },
      'Thời gian ẩn danh',
      'Mức làm tròn và khoảng trì hoãn tối đa khi bật trì hoãn.',
      ['campus'],
      school,
    ),
    'campus.places.ratingPolicy': config(
      campusPlaceScorePolicy,
      {
        step: 1,
        aggregate: 'arithmetic_mean',
        rounding: 'half_up',
        decimals: 2,
        minReviewCount: 1,
      },
      'Cách hiển thị điểm quán',
      'Bước chấm điểm, cách lấy trung bình, làm tròn và số đánh giá tối thiểu.',
      ['campus'],
      school,
    ),
    'campus.map.basemap': config(
      campusBasemap,
      { tilesUrl: '', assetsUrl: '', maxZoom: 19, focusZoom: 17 },
      'Nền bản đồ',
      'Nguồn PMTiles và thư mục font, sprite tự host; để trống thì chỉ hiện danh sách.',
      ['campus'],
      school,
    ),
    'campus.map.build': config(
      campusBasemapBuildConfig,
      {
        sourceUrl: 'https://build.protomaps.com/{date}.pmtiles',
        lookbackDays: 7,
        assetsUrl:
          'https://raw.githubusercontent.com/protomaps/basemaps-assets/main',
        fontStacks: [
          'Noto Sans Regular',
          'Noto Sans Medium',
          'Noto Sans Italic',
        ],
        glyphRanges: ['0-255', '256-511', '768-1023', '7680-7935', '8192-8447'],
        flavors: ['light', 'dark'],
        maxZoom: 15,
        maxTiles: 20_000,
        concurrency: 8,
        timeoutSeconds: 30,
        pollSeconds: 10,
        staleMinutes: 30,
        keepBuilds: 5,
      },
      'Tạo nền bản đồ',
      'Nguồn dữ liệu OpenStreetMap, font và giới hạn khi trường tự tạo nền bản đồ trong trang quản trị.',
      ['campus'],
    ),
    'campus.jobs.batchSize': config(
      z.int().min(1).max(1000),
      50,
      'Cỡ lô tác vụ Campus',
      'Số dòng công bố hoặc dọn bằng chứng mỗi lượt.',
      ['campus'],
    ),
    'campus.jobs.intervalSeconds': config(
      positive,
      10,
      'Chu kỳ Campus',
      'Chu kỳ công bố đánh giá và dọn bằng chứng.',
      ['campus'],
    ),
    'campus.api.limits': config(
      z.strictObject({
        page: positive,
        text: positive,
        name: positive,
        photos: positive,
        polygonPoints: positive,
        radiusMeters: positive,
        importRows: positive,
      }),
      {
        page: 50,
        text: 2000,
        name: 160,
        photos: 8,
        polygonPoints: 128,
        radiusMeters: 10000,
        importRows: 1000,
      },
      'Giới hạn Campus',
      'Giới hạn phân trang, nội dung và bản đồ.',
      ['campus'],
      school,
    ),
  },
);
export const campusFeatures = defineFeatureSection(
  'campus',
  'Tiện ích học đường',
  {
    'campus.teachers.enabled': toggle(
      true,
      'Giáo viên',
      'Hiện đánh giá giáo viên.',
      ['school'],
      ['campus'],
    ),
    'campus.places.enabled': toggle(
      true,
      'Bản đồ',
      'Hiện bản đồ và quán.',
      ['school'],
      ['campus'],
    ),
    'campus.saved.enabled': toggle(
      true,
      'Mục đã lưu',
      'Cho phép lưu mục riêng tư.',
      ['school'],
      ['campus'],
    ),
    'campus.review.randomDelay': toggle(
      false,
      'Trì hoãn đánh giá ẩn danh',
      'Trì hoãn công bố đánh giá ẩn danh.',
      ['school'],
      ['campus'],
    ),
  },
);
