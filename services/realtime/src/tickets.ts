import { createHash, randomBytes } from 'node:crypto';
import type { Principal } from './session-hub.js';

type TicketStore = {
  save(key: string, value: string, ttl: number): Promise<boolean>;
  take(key: string): Promise<string | null>;
};

const keyOf = (ticket: string) =>
  `realtime:ticket:${createHash('sha256').update(ticket).digest('hex')}`;

export function createTickets(
  store: TicketStore,
  revoked: (sessionId: string) => Promise<boolean>,
  now = Date.now,
) {
  return {
    async issue(principal: Principal, ttlMs: number) {
      if (await revoked(principal.sessionId)) return;
      const expiresAt = Math.min(principal.expiresAt, now() + ttlMs);
      const ttl = expiresAt - now();
      if (ttl <= 0) return;
      const ticket = randomBytes(32).toString('base64url');
      if (
        !(await store.save(
          keyOf(ticket),
          JSON.stringify({ principal, expiresAt }),
          ttl,
        ))
      )
        return;
      return { ticket, expiresAt: new Date(expiresAt).toISOString() };
    },
    async consume(ticket: string) {
      const value = await store.take(keyOf(ticket));
      if (!value) return;
      const { principal, expiresAt } = JSON.parse(value) as {
        principal: Principal;
        expiresAt: number;
      };
      if (expiresAt <= now() || (await revoked(principal.sessionId))) return;
      return principal;
    },
  };
}
