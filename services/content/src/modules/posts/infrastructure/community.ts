import {
  communityRoutes,
  internalRoutes,
  managerPermissionResult,
} from '@ltt/contracts';
import { captureTrace, createServiceTokenSigner } from '@ltt/service-kit';
import type { env } from '../../../env.js';

type Options = Pick<
  ReturnType<typeof env.read>,
  'COMMUNITY_ORIGIN' | 'SERVICE_SIGNING_KEY' | 'STARTUP_TIMEOUT_MS'
>;

export type ManagerLookup = (
  userId: string,
  accountId: string,
  requestId: string,
) => Promise<ReturnType<typeof managerPermissionResult.parse>['manager']>;

export function createManagerLookup(
  options: Options,
  timeoutMs: () => number,
): ManagerLookup {
  const route = communityRoutes.managerPermission;
  const sign = createServiceTokenSigner('content', options.SERVICE_SIGNING_KEY);
  return async (userId, accountId, requestId) => {
    if (!internalRoutes.allows(route.target, route, 'content'))
      throw new Error('Chưa cấu hình tuyến kiểm tra người quản lý.');
    const url = new URL(
      route.path,
      options.COMMUNITY_ORIGIN ?? 'http://community:3000',
    );
    url.searchParams.set('userId', userId);
    url.searchParams.set('accountId', accountId);
    const headers = new Headers({ 'x-service-token': sign(route.target) });
    const { request_id, traceparent, tracestate } = captureTrace(requestId);
    if (request_id) headers.set('x-request-id', request_id);
    if (traceparent) headers.set('traceparent', traceparent);
    if (tracestate) headers.set('tracestate', tracestate);
    const response = await fetch(url, {
      method: route.method,
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs()),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Không kiểm tra được người quản lý.');
    }
    return managerPermissionResult.parse(await response.json()).manager;
  };
}
