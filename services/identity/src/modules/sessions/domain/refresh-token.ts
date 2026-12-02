export function validRefreshToken(token: string) {
  return /^[A-Za-z0-9_-]{43}$/u.test(token);
}
