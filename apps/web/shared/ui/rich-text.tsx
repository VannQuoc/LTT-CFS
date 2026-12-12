import Link from 'next/link';
import type { ReactNode } from 'react';
import { hashtagKey, hashtagPattern } from '../lib/hashtag';

type Entities = {
  hashtags?: readonly { key: string }[];
  mentions?: readonly { handle: string; tokens: readonly string[] }[];
};

const mentionPattern = /(?<![\p{L}\p{N}_.@])@([a-z0-9][a-z0-9._]{1,62})/giu;

/**
 * Thân bài có hashtag và nhắc tên thành link. Chỉ những thẻ và handle server đã trả
 * trong entity mới thành link (docs/frontend/components.md, `RichText`); chữ còn lại
 * giữ nguyên, kể cả `@everyone` hay handle không còn tồn tại.
 */
export function RichText({
  text,
  hashtags,
  mentions,
  className,
}: Entities & { text: string; className?: string }) {
  const tags = new Set(hashtags?.map(({ key }) => key));
  const people = new Map<string, string>();
  for (const mention of mentions ?? [])
    for (const token of mention.tokens) people.set(token, mention.handle);

  const pieces: ReactNode[] = [];
  const matches = [
    ...(tags.size ? text.matchAll(hashtagPattern) : []),
    ...(people.size ? text.matchAll(mentionPattern) : []),
  ].sort((a, b) => a.index - b.index);
  let cursor = 0;
  for (const match of matches) {
    if (match.index < cursor) continue;
    const raw = match[0];
    const value = match[1]!;
    let link: ReactNode = null;
    let length = raw.length;
    if (raw.startsWith('#')) {
      const key = hashtagKey(value);
      if (tags.has(key))
        link = (
          <Link href={'/tag/' + encodeURIComponent(key)} className="rich-link">
            {raw}
          </Link>
        );
    } else {
      // Dấu chấm cuối câu không thuộc handle: thử bỏ dần dấu chấm ở cuối.
      let token = value.toLowerCase();
      while (token.endsWith('.') && !people.has(token))
        token = token.slice(0, -1);
      const handle = people.get(token);
      if (handle) {
        length = token.length + 1;
        link = (
          <Link href={'/u/' + encodeURIComponent(handle)} className="rich-link">
            {raw.slice(0, length)}
          </Link>
        );
      }
    }
    if (!link) continue;
    if (match.index > cursor) pieces.push(text.slice(cursor, match.index));
    pieces.push(<span key={match.index}>{link}</span>);
    cursor = match.index + length;
  }
  if (cursor < text.length) pieces.push(text.slice(cursor));
  return <p className={className}>{pieces}</p>;
}
