import { createSessionRevocationIndex } from '@ltt/service-kit';

type Principal = { userId: string; sessionId: string };
type Options = {
  verify(token: string): Promise<Principal | undefined>;
  list(cursor: string | undefined): Promise<unknown>;
  lookup(sessionId: string): Promise<boolean>;
  maxLagMs(): number;
  clock?: () => number;
};

export function createGatewayAuthentication({
  verify,
  list,
  lookup,
  maxLagMs,
  clock = () => performance.now(),
}: Options) {
  const index = createSessionRevocationIndex();
  let lastCaughtUp = -Infinity;
  let lastPruned = -Infinity;
  let hydrated = false;
  function prune() {
    const now = clock();
    if (now - lastPruned >= maxLagMs()) {
      index.prune();
      lastPruned = now;
    }
  }
  return {
    get ready() {
      return hydrated;
    },
    async hydrate() {
      await index.hydrate(list);
      hydrated = true;
    },
    async handle(event: unknown) {
      await index.handle(event);
      prune();
    },
    caughtUp(observedAt: number) {
      prune();
      lastCaughtUp = Math.max(lastCaughtUp, observedAt);
    },
    stale() {
      lastCaughtUp = -Infinity;
    },
    async authenticate(token: string, sensitive: boolean) {
      if (!hydrated) throw new Error('Chưa nạp trạng thái thu hồi phiên.');
      const principal = await verify(token);
      if (!principal || index.isRevoked(principal.sessionId)) return;
      if (
        sensitive &&
        clock() - lastCaughtUp >= maxLagMs() &&
        ((await lookup(principal.sessionId)) ||
          index.isRevoked(principal.sessionId))
      )
        return;
      return principal;
    },
  };
}
