import { createHash } from 'node:crypto';
import type { createValkeyClient } from '@ltt/service-kit';

// Both quotas are evaluated against the server clock and charged together.
const take = `
local time = redis.call('TIME')
local now = tonumber(time[1]) * 1000000 + tonumber(time[2])
local arrivals = {}
local wait = 0
for i, key in ipairs(KEYS) do
  local rate = tonumber(ARGV[i])
  local period = tonumber(ARGV[#KEYS + i]) or 1000000
  local interval = math.floor(period / rate)
  local tat = tonumber(redis.call('GET', key)) or now
  local nextArrival = math.max(tat, now) + interval
  arrivals[i] = nextArrival
  wait = math.max(wait, nextArrival - now - interval * rate)
end
if wait > 0 then return wait end
for i, key in ipairs(KEYS) do
  local nextArrival = arrivals[i]
  local ttl = math.ceil((nextArrival - now) / 1000)
  redis.call('SET', key, string.format('%.0f', nextArrival), 'PX', ttl)
end
return 0
`;

export async function takeValkeyQuota(
  client: ReturnType<typeof createValkeyClient>,
  keys: readonly string[],
  rates: readonly number[],
  periods: readonly number[] = [],
) {
  if (client.status !== 'ready') return 0;
  const valkeyKeys = keys.map(
    (key) =>
      `gateway:ratelimit:${createHash('sha256').update(key).digest('hex')}`,
  );
  const wait = await client.eval(
    take,
    valkeyKeys.length,
    ...valkeyKeys,
    ...rates,
    ...periods,
  );
  if (typeof wait !== 'number' || !Number.isSafeInteger(wait) || wait < 0)
    throw new Error('Phản hồi giới hạn tần suất không hợp lệ.');
  return wait;
}
