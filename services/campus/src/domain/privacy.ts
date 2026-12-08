export function validScores(
  scores: Record<string, number>,
  criteria: readonly string[],
  scale: { min: number; max: number },
) {
  return (
    Object.keys(scores).length === criteria.length &&
    criteria.every((key) => {
      const score = scores[key];
      return (
        Object.hasOwn(scores, key) &&
        score !== undefined &&
        Number.isInteger(score) &&
        score >= scale.min &&
        score <= scale.max
      );
    })
  );
}

export function publicTime(date: Date, roundMinutes: number) {
  const window = roundMinutes * 60_000;
  return new Date(Math.floor(date.getTime() / window) * window).toISOString();
}

export function publicationTime(now: Date, delayMinutes: number) {
  return new Date(now.getTime() + delayMinutes * 60_000);
}
