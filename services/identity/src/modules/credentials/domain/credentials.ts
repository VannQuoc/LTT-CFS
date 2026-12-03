const mailbox =
  /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const hostname =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function normalizeEmail(input: string): string | undefined {
  const email = input.trim().toLowerCase();
  if (email.length > 254) return undefined;

  const [local, domain, extra] = email.split('@');
  if (!local || !domain || extra !== undefined || local.length > 64)
    return undefined;
  return mailbox.test(local) && hostname.test(domain) ? email : undefined;
}

export type PasswordPolicy = {
  minLength: number;
  maxBytes: number;
};

export function validPasswordSize(password: string, maxBytes: number) {
  return password.length > 0 && Buffer.byteLength(password, 'utf8') <= maxBytes;
}
