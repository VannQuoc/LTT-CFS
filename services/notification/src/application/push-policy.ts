const minutesPerHour = 60;
const minutesPerDay = 24 * minutesPerHour;
const millisecondsPerMinute = 60_000;

export function quietUntil(
  now: Date,
  start: number,
  end: number,
  offsetMinutes: number,
) {
  const utcMinute = Math.floor(now.getTime() / millisecondsPerMinute);
  const local =
    (((utcMinute + offsetMinutes) % minutesPerDay) + minutesPerDay) %
    minutesPerDay;
  const startMinute = start * minutesPerHour;
  const endMinute = end * minutesPerHour;
  const quiet =
    startMinute < endMinute
      ? local >= startMinute && local < endMinute
      : startMinute !== endMinute &&
        (local >= startMinute || local < endMinute);
  if (quiet) {
    const remaining = (endMinute - local + minutesPerDay) % minutesPerDay;
    return new Date((utcMinute + remaining) * millisecondsPerMinute);
  }
}
