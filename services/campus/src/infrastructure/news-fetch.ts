import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import type { IncomingHttpHeaders } from 'node:http';
import { isIPv4 } from 'node:net';

export const crawlerName = 'LTTConfession';
type Rule = { allow: boolean; pattern: string };
type Group = { agents: string[]; rules: Rule[] };

function matches(pattern: string, path: string) {
  const last = pattern.endsWith('$');
  const parts = (last ? pattern.slice(0, -1) : pattern).split('*');
  if (!path.startsWith(parts[0]!)) return false;
  if (parts.length === 1) return !last || path === parts[0];
  let start = parts[0]!.length;
  for (const part of parts.slice(1, last ? -1 : undefined)) {
    const index = path.indexOf(part, start);
    if (index < 0) return false;
    start = index + part.length;
  }
  return (
    !last ||
    (path.endsWith(parts.at(-1)!) &&
      start <= path.length - parts.at(-1)!.length)
  );
}

export function robotsAllow(
  document: string,
  path: string,
  agent = crawlerName,
) {
  const groups: Group[] = [];
  let group: Group | undefined;
  for (const line of document.split(/\r?\n/u)) {
    const [rawKey, ...rest] = line.split('#', 1)[0]!.split(':');
    const key = rawKey?.trim().toLowerCase();
    const value = rest.join(':').trim();
    if (key === 'user-agent' && value) {
      if (!group || group.rules.length) {
        group = { agents: [], rules: [] };
        groups.push(group);
      }
      group.agents.push(value.toLowerCase());
    } else if (
      group &&
      (key === 'allow' || key === 'disallow') &&
      value.startsWith('/')
    ) {
      group.rules.push({ allow: key === 'allow', pattern: value });
    }
  }
  const specific = groups.filter(({ agents }) =>
    agents.includes(agent.toLowerCase()),
  );
  const rules = (
    specific.length
      ? specific
      : groups.filter(({ agents }) => agents.includes('*'))
  ).flatMap(({ rules }) => rules);
  let answer = true,
    length = -1;
  for (const { allow, pattern } of rules) {
    const rank = Buffer.byteLength(pattern.replace(/[*$]/gu, ''));
    if (
      (rank > length || (rank === length && allow)) &&
      matches(pattern, path)
    ) {
      answer = allow;
      length = rank;
    }
  }
  return answer;
}

export function publicAddress(address: string) {
  if (!isIPv4(address)) return false;
  const [a, b, c] = address.split('.').map(Number);
  return (
    a !== undefined &&
    b !== undefined &&
    a > 0 &&
    a < 224 &&
    a !== 10 &&
    a !== 127 &&
    !(a === 100 && b >= 64 && b <= 127) &&
    !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) &&
    !(a === 192 && [0, 168].includes(b)) &&
    !(a === 198 && [18, 19].includes(b)) &&
    !(a === 198 && b === 51 && c === 100) &&
    !(a === 203 && b === 0 && c === 113)
  );
}

export async function fetchSchoolPage(
  url: URL,
  cap: number,
  signal: AbortSignal,
  conditional: Record<string, string> = {},
) {
  if (url.protocol !== 'https:' || url.username || url.password || url.port)
    throw new Error('Nguồn tin không hợp lệ.');
  const ips = await lookup(url.hostname, { family: 4, all: true });
  signal.throwIfAborted();
  if (!ips.length || ips.some(({ address }) => !publicAddress(address)))
    throw new Error('Địa chỉ nguồn tin không hợp lệ.');
  const address = ips[0]!.address;
  return new Promise<{
    status: number;
    text: string;
    headers: IncomingHttpHeaders;
  }>((resolve, reject) => {
    const req = request(
      url,
      {
        family: 4,
        signal,
        agent: false,
        lookup: (_host, _options, callback) => callback(null, address, 4),
        headers: {
          'user-agent': crawlerName,
          'accept-encoding': 'identity',
          ...conditional,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        let bytes = 0;
        res.on('data', (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > cap) req.destroy(new Error('Nguồn tin vượt kích thước.'));
          else chunks.push(chunk);
        });
        res.on('error', reject);
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            text: Buffer.concat(chunks).toString('utf8'),
            headers: res.headers,
          }),
        );
      },
    );
    req.on('error', reject);
    req.end();
  });
}
