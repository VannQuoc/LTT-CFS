export function hashtagKey(tag: string) {
  return tag
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('đ', 'd')
    .normalize('NFC');
}

export function parseHashtags(body: string, limit: number, maxLength: number) {
  const tags = new Map<string, string>();
  for (const match of body
    .normalize('NFC')
    .matchAll(
      /(?<![\p{L}\p{N}\p{M}_#])#([\p{L}\p{N}_][\p{L}\p{N}\p{M}_]*)/gu,
    )) {
    if (tags.size === limit) break;
    const display = match[1]!;
    if (display.length > maxLength) continue;
    const key = hashtagKey(display);
    if (!tags.has(key)) tags.set(key, display);
  }
  return [...tags].map(([key, display]) => ({ key, display }));
}
