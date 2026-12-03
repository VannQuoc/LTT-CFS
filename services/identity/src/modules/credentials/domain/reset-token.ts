const resetToken =
  /^([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})\.([A-Za-z0-9_-]{43})$/u;

export function splitResetToken(value: string) {
  const match = resetToken.exec(value);
  if (!match?.[1] || !match[2]) return;
  return { selector: match[1], secret: match[2] };
}

export type ResetToken = NonNullable<ReturnType<typeof splitResetToken>>;
