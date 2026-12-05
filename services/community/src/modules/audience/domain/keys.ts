export function buildAudienceKeys(keys: readonly string[]): string[] {
  return [...new Set(['public', ...keys])].sort();
}
