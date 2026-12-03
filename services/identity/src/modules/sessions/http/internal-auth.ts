import { identityProblems, internalRoutes, p1Failure } from '@ltt/contracts';
import type { InternalRoute, P1ProblemCode } from '@ltt/contracts';

export type VerifyService = (
  token: string,
  route: InternalRoute,
) => Promise<string | undefined>;

const headers = { 'cache-control': 'no-store' };

export function identityJson(body: unknown) {
  return Response.json(body, { headers });
}

export function identityEmpty() {
  return new Response(null, { status: 204, headers });
}

export function p1FailureResponse(code: P1ProblemCode) {
  const body = p1Failure(code);
  return Response.json(body, {
    status: body.status,
    headers: { ...headers, 'content-type': 'application/problem+json' },
  });
}

export function identityFailure(
  code: keyof typeof identityProblems,
  detail?: string,
) {
  const status = identityProblems[code];
  return Response.json(
    { type: 'about:blank', title: code, detail, status, code },
    {
      status,
      headers: { ...headers, 'content-type': 'application/problem+json' },
    },
  );
}

export async function authorizedCaller(
  verify: VerifyService,
  token: string,
  route: InternalRoute,
) {
  const caller = await verify(token, route);
  return (
    caller !== undefined && internalRoutes.allows('identity', route, caller)
  );
}

export function sessionCursor(request: Request) {
  const query = new URL(request.url).searchParams;
  const cursors = query.getAll('cursor');
  if (cursors.length > 1 || [...query.keys()].some((key) => key !== 'cursor'))
    return null;
  return cursors[0];
}
