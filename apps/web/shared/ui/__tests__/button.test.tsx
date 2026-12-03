import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button } from '../button';

describe('Button asChild', () => {
  it('render liên kết ngay cả khi không có icon', () => {
    const markup = renderToStaticMarkup(
      <Button asChild>
        <a href="/register">Tạo tài khoản</a>
      </Button>,
    );
    expect(markup).toMatch(/^<a /);
    expect(markup).toContain('href="/register"');
    expect(markup).not.toContain('<button');
  });

  it('đặt icon và nội dung bên trong liên kết', () => {
    const markup = renderToStaticMarkup(
      <Button asChild icon={<span aria-hidden="true">+</span>}>
        <a href="/feed">Bảng tin</a>
      </Button>,
    );
    expect(markup).toContain('<span aria-hidden="true">+</span>Bảng tin</a>');
  });
});
