import { expect, it } from 'vitest';
import {
  hashtagKey,
  parseHashtags,
} from '../src/modules/posts/domain/hashtags.js';

it('gộp hashtag khác hoa thường và dấu, giữ lần viết đầu và giới hạn khoá', () => {
  expect(
    parseHashtags('#Đề_Thi #de_thi (#Đa\u0300Nă\u0303ng) #2026 #bỏ', 3, 128),
  ).toEqual([
    { key: 'de_thi', display: 'Đề_Thi' },
    { key: 'danang', display: 'ĐàNẵng' },
    { key: '2026', display: '2026' },
  ]);
  expect(hashtagKey('ĐỀ_Thi')).toBe('de_thi');
});

it('bỏ dấu thăng rỗng, thẻ dính liền từ và tôn trọng giới hạn 0', () => {
  expect(
    parseHashtags('abc#gan ##khep # !#ok-đuôi #東京 #12345', 10, 4),
  ).toEqual([
    { key: 'ok', display: 'ok' },
    { key: '東京', display: '東京' },
  ]);
  expect(parseHashtags('#thu', 0, 128)).toEqual([]);
});
