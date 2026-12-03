import { postId } from '@ltt/contracts';
import { z } from 'zod';
import type { PostPosition } from '../domain/post.js';

const position = z.strictObject({ createdAt: z.iso.datetime(), id: postId });

export function encodeCursor(row: PostPosition | undefined) {
  if (!row) return null;
  return Buffer.from(
    JSON.stringify({ createdAt: row.createdAt, id: row.id }),
  ).toString('base64url');
}

export function decodeCursor(cursor: string | undefined) {
  if (cursor === undefined) return undefined;
  try {
    const bytes = Buffer.from(cursor, 'base64url');
    if (bytes.toString('base64url') === cursor) {
      const parsed = position.safeParse(JSON.parse(bytes.toString('utf8')));
      if (parsed.success) return parsed.data;
    }
  } catch {
    return null;
  }
  return null;
}
