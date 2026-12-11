import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RichText } from '../../ui/rich-text';
import { hashtagKey } from '../hashtag';

describe('Khoá hashtag', () => {
  it('giống Content: chữ thường, bỏ dấu, đ thành d', () => {
    expect(hashtagKey('Đề_Thi')).toBe('de_thi');
    expect(hashtagKey('VănNghệ')).toBe('vannghe');
    expect(hashtagKey('lost_found')).toBe('lost_found');
  });
});

describe('RichText', () => {
  it('chỉ biến hashtag server đã trả thành link, gồm cả cách viết khác', () => {
    const html = renderToStaticMarkup(
      <RichText
        text="Ôn #Đề_Thi cùng #de_thi, còn #khac thì không"
        hashtags={[{ key: 'de_thi' }]}
      />,
    );
    expect(html.match(/href="\/tag\/de_thi"/gu)).toHaveLength(2);
    expect(html).toContain('#khac thì không');
    expect(html).not.toContain('/tag/khac');
  });

  it('nhắc tên theo token của server, bỏ dấu chấm cuối câu', () => {
    const html = renderToStaticMarkup(
      <RichText
        text="Cảm ơn @Khanh.Linh. Còn @everyone và @nguoila thì giữ nguyên"
        mentions={[{ handle: 'khanh.linh', tokens: ['khanh.linh'] }]}
      />,
    );
    expect(html).toContain(
      '<a class="rich-link" href="/u/khanh.linh">@Khanh.Linh</a></span>. Còn',
    );
    expect(html).not.toContain('/u/everyone');
    expect(html).not.toContain('/u/nguoila');
  });

  it('không nhận # dính liền sau chữ như server', () => {
    const html = renderToStaticMarkup(
      <RichText text="abc#de_thi" hashtags={[{ key: 'de_thi' }]} />,
    );
    expect(html).not.toContain('href');
  });
});
