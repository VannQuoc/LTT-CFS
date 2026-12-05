export function fresh(proof: Date, now: Date, minutes: number) {
  const age = now.getTime() - proof.getTime();
  return age >= 0 && age < minutes * 60_000;
}
