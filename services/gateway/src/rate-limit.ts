import type { SettingsClient } from '@ltt/service-kit';

const secondUs = 1_000_000;

type Rates = {
  ip: number;
  user: number;
  localIp: number;
  localUser: number;
  localTotal: number;
};

export function readGatewayRates(settings: Pick<SettingsClient, 'get'>): Rates {
  return {
    ip: settings.get('ratelimit.gateway.ipPerSecond'),
    user: settings.get('ratelimit.gateway.userPerSecond'),
    localIp: settings.get('ratelimit.gateway.localIpPerSecond'),
    localUser: settings.get('ratelimit.gateway.localUserPerSecond'),
    localTotal: settings.get('ratelimit.gateway.localTotalPerSecond'),
  };
}

type Options = {
  rates(): Rates;
  maxLocalKeys(): number;
  distributed(
    keys: readonly string[],
    rates: readonly number[],
  ): Promise<number>;
  clock?: () => number;
};

function nextArrival(tat: number, now: number, rate: number) {
  const interval = Math.floor(secondUs / rate);
  const next = Math.max(tat, now) + interval;
  return { next, wait: Math.max(0, next - now - interval * rate) };
}

export function createGatewayRateLimit({
  rates,
  maxLocalKeys,
  distributed,
  clock = () => Math.floor(performance.now() * 1000),
}: Options) {
  const local = new Map<string, { tat: number; expires: number }>();
  let totalTat = 0;

  function takeLocal(key: string, rate: number, now: number) {
    for (const [oldKey, entry] of local) {
      if (entry.expires > now) break;
      local.delete(oldKey);
    }
    const entry = local.get(key);
    if (!entry && local.size >= maxLocalKeys()) {
      const oldest = local.values().next().value;
      if (oldest) return oldest.expires - now;
    }
    const { next, wait } = nextArrival(entry?.tat ?? now, now, rate);
    if (wait === 0) {
      // Updating a key moves it to the end, in expiration order.
      local.delete(key);
      local.set(key, { tat: next, expires: now + secondUs });
    }
    return wait;
  }

  return {
    beforeAuth(ip: string) {
      const limits = rates();
      const now = clock();
      const total = nextArrival(totalTat, now, limits.localTotal);
      if (total.wait > 0) return total.wait;
      const wait = takeLocal(`ip:${ip}`, limits.localIp, now);
      if (wait === 0) totalTat = total.next;
      return wait;
    },
    async afterAuth(ip: string, userId?: string) {
      const limits = rates();
      const keys = [`ip:${ip}`];
      const quotas = [limits.ip];
      if (userId) {
        const key = `user:${userId.toLowerCase()}`;
        const wait = takeLocal(key, limits.localUser, clock());
        if (wait > 0) return wait;
        keys.push(key);
        quotas.push(limits.user);
      }
      try {
        return await distributed(keys, quotas);
      } catch {
        // The process has already charged its local buckets.
        return 0;
      }
    },
  };
}

export function retryAfterSeconds(waitUs: number) {
  return String(Math.ceil(waitUs / secondUs));
}
