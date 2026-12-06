import { RelationFailure } from './relation.js';

export type Cursor = { created_at: string; id: string };

const timestamp = /^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u;
const accountId =
  /^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/iu;

function isCursor(data: unknown): data is Cursor {
  if (
    !data ||
    typeof data !== 'object' ||
    Object.keys(data).length !== 2 ||
    !('created_at' in data) ||
    !('id' in data) ||
    typeof data.created_at !== 'string' ||
    typeof data.id !== 'string' ||
    data.created_at.length !== 27 ||
    data.id.length !== 36 ||
    !timestamp.test(data.created_at) ||
    !accountId.test(data.id)
  )
    return false;
  const date = new Date(data.created_at);
  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 19) === data.created_at.slice(0, 19)
  );
}

export function encodeCursor(cursor: Cursor) {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

export function decodeCursor(value: string | undefined): Cursor | undefined {
  if (value === undefined) return undefined;
  if (/^[A-Za-z0-9_-]{1,128}$/u.test(value)) {
    try {
      const data = Buffer.from(value, 'base64url');
      if (data.toString('base64url') === value) {
        const decoded: unknown = JSON.parse(data.toString('utf8'));
        if (isCursor(decoded)) return decoded;
      }
    } catch {
      // Dữ liệu con trỏ do bên gọi cung cấp.
    }
  }
  throw new RelationFailure('p1.invalid_request');
}
