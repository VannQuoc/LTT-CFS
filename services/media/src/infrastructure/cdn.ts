export interface Cdn {
  purge(urls: readonly string[], signal: AbortSignal): Promise<void>;
}

export function cloudflare(zone: string, token: string): Cdn {
  return {
    async purge(urls, signal) {
      const response = await fetch(
        `https://api.cloudflare.com/client/v4/zones/${zone}/purge_cache`,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${token}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ files: urls }),
          signal,
        },
      );
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error('Cloudflare từ chối xoá cache.');
      }
      const result: unknown = await response.json();
      if (
        typeof result !== 'object' ||
        result === null ||
        !('success' in result) ||
        result.success !== true
      )
        throw new Error('Cloudflare chưa xoá cache.');
    },
  };
}
