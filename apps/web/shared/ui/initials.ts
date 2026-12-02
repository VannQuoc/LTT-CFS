/** Hai chữ cái đầu của hai từ cuối trong tên tiếng Việt ("Nguyễn Thị Ánh" → "TÁ"). */
export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/u)
    .filter(Boolean)
    .slice(-2)
    .map((word) => word[0]?.toLocaleUpperCase('vi') ?? '')
    .join('');
}
