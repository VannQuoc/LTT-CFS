export function latestErasureEntries<
  Entry extends { userId: string; action: string },
>(entries: readonly Entry[]) {
  const latest = new Map<
    string,
    {
      entry: Entry;
      request: Entry | undefined;
      version: number;
    }
  >();
  for (const entry of entries) {
    const previous = latest.get(entry.userId);
    latest.set(entry.userId, {
      entry,
      request: entry.action === 'requested' ? entry : previous?.request,
      version: (previous?.version ?? 0) + 1,
    });
  }
  return latest.values();
}
