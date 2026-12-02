import { describe, expect, it } from 'vitest';
import { cn } from '../cn';
import { initials } from '../initials';

describe('initials', () => {
  it('lấy chữ đầu của hai từ cuối, giữ dấu tiếng Việt', () => {
    expect(initials('Nguyễn Thị Ánh')).toBe('TÁ');
    expect(initials('  Lê   Minh ')).toBe('LM');
    expect(initials('đức')).toBe('Đ');
  });
});

describe('cn', () => {
  it('bỏ giá trị rỗng', () => {
    expect(cn('a', false, undefined, 'b', null, '')).toBe('a b');
  });
});
