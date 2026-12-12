import { emailRoutes, identityRoutes, p1Routes } from '@ltt/contracts';
import type { FastifyRequest, ServiceDefinition } from '@ltt/service-kit';

type Handler = (
  request: Request,
  serviceToken: string,
  accessToken: string,
  sessionId: string,
) => Promise<Response>;
const routes = [
  ...identityRoutes,
  emailRoutes.webhook,
  emailRoutes.verifyUnsubscribe,
  emailRoutes.deliver,
  ...Object.values(p1Routes).filter((route) => route.target === 'identity'),
];
type Path = (typeof routes)[number]['path'];

function singleHeader(request: FastifyRequest, name: string) {
  const values = request.raw.headersDistinct?.[name];
  return values?.length === 1 ? values[0] : undefined;
}

export function registerIdentityRoutes(
  server: Parameters<ServiceDefinition['routes']>[0],
  handlers: Record<Path, Handler>,
) {
  for (const { path, method, permission } of routes) {
    server.route({
      method,
      url: path,
      exposeHeadRoute: false,
      config: {
        permission,
        ...((path === '/internal/v1/auth/register' ||
          path.startsWith('/internal/v1/email/') ||
          path === '/internal/v1/auth/signup-invites') && {
          logFailureContext: false,
        }),
      },
      async handler(request, reply) {
        const token = singleHeader(request, 'x-service-token') ?? '';
        const authorization = singleHeader(request, 'authorization');
        const access =
          /^Bearer ([^\s,]+)$/iu.exec(authorization ?? '')?.[1] ?? '';
        const rawTarget = request.url;
        const query = rawTarget.includes('?')
          ? rawTarget.slice(rawTarget.indexOf('?'))
          : '';
        const body =
          method !== 'GET' && request.body !== undefined
            ? JSON.stringify(request.body)
            : undefined;
        const input = new Request('http://identity' + path + query, {
          method,
          ...(body !== undefined && { body }),
        });
        const { sessionId, id } = (request.params ?? {}) as {
          sessionId?: string;
          id?: string;
        };
        const response = await handlers[path](
          input,
          token,
          access,
          sessionId ?? id ?? '',
        );
        for (const [name, value] of response.headers)
          void reply.header(name, value);
        return reply
          .code(response.status)
          .send(
            response.body
              ? Buffer.from(await response.arrayBuffer())
              : undefined,
          );
      },
    });
  }
}
