import {
  actingAccountHeader,
  internalRoutes,
  notificationActivityHeader,
} from '@ltt/contracts';
import type { InternalRoute } from '@ltt/contracts';
import { captureTrace } from '@ltt/service-kit';

type HttpRoute = Extract<InternalRoute, { method: string }>;

export function createInternalHttp({
  origins,
  sign,
  timeoutMs,
  fetcher = fetch,
}: {
  origins: ReadonlyMap<string, string>;
  sign(target: string): string;
  timeoutMs(): number;
  fetcher?: typeof fetch;
}) {
  return async (
    target: string,
    route: HttpRoute,
    options: {
      sessionId?: string;
      id?: string;
      params?: Readonly<Record<string, string>>;
      cursor?: string;
      query?: Readonly<Record<string, string>>;
      authorization?: string;
      actingAccountId?: string;
      body?: object;
      requestId?: string;
      idempotencyKey?: string;
      ifMatch?: string;
      ifNoneMatch?: string;
    } = {},
  ) => {
    const origin = origins.get(target);
    if (!origin || !internalRoutes.allows(target, route, 'gateway'))
      throw new Error('Tuyến HTTP nội bộ chưa được cấp cho Gateway.');

    const path = route.path.replace(
      /:([a-z][a-z0-9]*)(?=\/|$)/giu,
      (_segment, name: string) => {
        if (options.params && Object.hasOwn(options.params, name)) {
          const value = options.params[name];
          if (value && value !== '.' && value !== '..')
            return encodeURIComponent(value);
        } else if (name === 'id' || name === 'sessionId') {
          const value = options[name];
          if (value && /^[0-9a-f-]+$/iu.test(value)) return value;
        }
        throw new Error('Thiếu tham số hợp lệ của tuyến nội bộ.');
      },
    );
    if (path.includes(':'))
      throw new Error('Gateway chưa hỗ trợ tham số của tuyến.');
    const url = new URL(path, origin);
    if (options.cursor !== undefined)
      url.searchParams.set('cursor', options.cursor);
    for (const [key, value] of Object.entries(options.query ?? {}))
      url.searchParams.set(key, value);
    const headers = new Headers({
      accept: 'application/json, application/problem+json',
      'x-service-token': sign(target),
    });
    const { request_id, traceparent, tracestate } = captureTrace(
      options.requestId,
    );
    if (request_id) headers.set('x-request-id', request_id);
    if (traceparent) headers.set('traceparent', traceparent);
    if (tracestate) headers.set('tracestate', tracestate);
    if (options.authorization)
      headers.set('authorization', options.authorization);
    if (options.actingAccountId && 'actAs' in route && route.actAs === true)
      headers.set(actingAccountHeader, options.actingAccountId);
    if (options.idempotencyKey)
      headers.set('idempotency-key', options.idempotencyKey);
    if (target === 'notification') headers.set(notificationActivityHeader, '1');
    if (options.ifNoneMatch) headers.set('if-none-match', options.ifNoneMatch);
    if (options.ifMatch) headers.set('if-match', options.ifMatch);
    if (options.body) headers.set('content-type', 'application/json');
    return fetcher(url, {
      method: route.method,
      headers,
      ...(options.body && { body: JSON.stringify(options.body) }),
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs()),
    });
  };
}
