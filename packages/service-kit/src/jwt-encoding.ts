export function decodeJwtPart(part: string) {
  const bytes = Buffer.from(part, 'base64url');
  if (bytes.toString('base64url') === part) return bytes;
}

export function parseJwtPart(part: string): unknown {
  try {
    return JSON.parse(decodeJwtPart(part)?.toString('utf8') ?? '');
  } catch {
    return undefined;
  }
}
