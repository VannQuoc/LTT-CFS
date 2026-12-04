import { createHash, randomBytes } from 'node:crypto';
import { generateInviteCode } from '../domain/invite-code.js';

export function newInviteCode() {
  return generateInviteCode(randomBytes);
}

export function hashInviteCode(code: string) {
  return createHash('sha256').update(code).digest();
}
