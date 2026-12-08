export function quietHours(now: Date, start: number, end: number) {
  const hour = (now.getUTCHours() + 7) % 24;
  if (start === end) return false;
  return start < end
    ? hour >= start && hour < end
    : hour >= start || hour < end;
}
