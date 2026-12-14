import { settingsRegistry } from '@ltt/contracts';
import { expect, it } from 'vitest';
import {
  publicAddress,
  robotsAllow,
} from '../src/infrastructure/news-fetch.js';
import { extractSchoolNews } from '../src/infrastructure/school-news.js';

it('chọn chỉ thị robots riêng, đường dẫn cụ thể và chặn địa chỉ nội bộ', () => {
  const policy =
    'User-agent: *\nDisallow: /\n\nUser-agent: LTTConfession\nDisallow: /staff\nAllow: /staff/news$';
  expect(robotsAllow(policy, '/school')).toBe(true);
  expect(robotsAllow(policy, '/staff/news')).toBe(true);
  expect(robotsAllow(policy, '/staff/news/secret')).toBe(false);
  expect(robotsAllow(policy, '/school', 'Other')).toBe(false);
  for (const ip of ['127.0.0.1', '10.0.0.1', '169.254.169.254', '::1', '8.8']) {
    expect(publicAddress(ip)).toBe(false);
  }
  expect(publicAddress('1.1.1.1')).toBe(true);
});

it('lấy tiêu đề, tóm tắt và liên kết từ mẫu trường', () => {
  const source = {
    id: 'school',
    url: 'https://school.example/news',
    intervalMinutes: 60,
    enabled: true,
    selectors: { item: '.item', title: 'h2', link: 'a', summary: 'p' },
  };
  expect(
    extractSchoolNews(
      '<article class="item"><h2>Lịch thi</h2><a href="/lich#file">Đọc</a><p>Thứ Hai</p></article>',
      source,
      settingsRegistry['campus.news.limits'].default,
    ),
  ).toMatchObject([
    {
      title: 'Lịch thi',
      summary: 'Thứ Hai',
      url: 'https://school.example/lich',
    },
  ]);
});
