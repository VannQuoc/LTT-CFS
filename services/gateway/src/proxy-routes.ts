import { BlockList, isIP } from 'node:net';
import {
  actingAccountHeader,
  audienceDetails,
  communityRoutes,
  signupInviteItem,
  signupInviteRequest,
  actingAccountId,
  actAsHeader,
  newPost,
  hasPermission,
  identityAccess,
  identityGatewayRoutes,
  identityInternalAccess,
  identityEmailRequest,
  identityInternalEmailRequest,
  identityInternalOtpConfirmation,
  identityInternalPasswordReset,
  identityInternalLogin,
  identityInternalRefresh,
  identityInternalRegistration,
  identityInternalTotpConfirmation,
  identityLogin,
  identityMfaProof,
  identityOtpConfirmation,
  identityPasswordReset,
  identityProblem,
  identityRegistration,
  identityRecoveryCodes,
  identityRequestAccepted,
  identityRetryAfterHeaders,
  identitySessionList,
  identitySessionParams,
  identitySessionQuery,
  identityTotpConfirmation,
  identityTotpEnrollment,
  identityAdminAccess,
  p1Failure,
  p1Problem,
  p1Routes,
  settingsProblem,
} from '@ltt/contracts';
import type {
  FastifyReply,
  FastifyRequest,
  ServiceDefinition,
} from '@ltt/service-kit';
import type { createGatewayAuthentication } from './authentication.js';
import { registerMediaProxies } from './media-proxy-routes.js';
import { registerNotificationProxies } from './notification-proxy-routes.js';
import { registerCampusProxies } from './campus-proxy-routes.js';
import { registerModerationProxies } from './moderation-proxy-routes.js';
import { registerMessagingProxies } from './messaging-proxy-routes.js';
import { registerSettingsProxies } from './settings-proxy-routes.js';
import { registerCommunityProxies } from './community-proxy-routes.js';
import type { createInternalHttp } from './internal-http.js';
import { registerP1Proxies } from './p1-proxy-routes.js';
import type { ExposeRoute } from './p1-proxy-routes.js';
import { retryAfterSeconds } from './rate-limit.js';
import type { createGatewayRateLimit } from './rate-limit.js';
import { registerGuestProxies } from './guest-proxy-routes.js';
import { registerEmailProxies } from './email-proxy-routes.js';

import type { createPermissionCache } from './permission-cache.js';

export type GatewayProxy = {
  call: ReturnType<typeof createInternalHttp>;
  authenticate: ReturnType<typeof createGatewayAuthentication>['authenticate'];
  rateLimit: ReturnType<typeof createGatewayRateLimit>;
  permissions?: ReturnType<typeof createPermissionCache>;
  publicOrigin: string;
  trustedPeers: readonly string[];
  webhookMaxBodyBytes?: () => number;
};

function header(request: FastifyRequest, name: string) {
  const values = request.raw.headersDistinct?.[name];
  if (values) return values.length === 1 ? values[0] : undefined;
  const value = request.headers[name];
  return typeof value === 'string' ? value : undefined;
}

function problem(
  reply: FastifyReply,
  status: number,
  code: string,
  title: string,
) {
  return reply
    .code(status)
    .type('application/problem+json')
    .send({ type: 'about:blank', title, status, code });
}

function invalidRequest(reply: FastifyReply) {
  return problem(
    reply,
    400,
    'identity.invalid_request',
    'Yêu cầu không hợp lệ',
  );
}

function invalidSession(reply: FastifyReply) {
  return problem(reply, 401, 'identity.invalid_session', 'Phiên không hợp lệ');
}

function rateLimited(reply: FastifyReply, waitUs: number) {
  return problem(
    reply.header('retry-after', retryAfterSeconds(waitUs)),
    429,
    'identity.rate_limited',
    'Quá nhiều yêu cầu',
  );
}

function quotaIp(ip: string | undefined) {
  if (!ip || ip.includes('%')) return 'unknown';
  const version = isIP(ip);
  if (version === 4) return ip;
  if (version !== 6) return 'unknown';
  const normalized = new URL(`http://[${ip}]`).hostname.slice(1, -1);
  const mapped = /^::ffff:([0-9a-f]+):([0-9a-f]+)$/u.exec(normalized);
  if (!mapped) return normalized;
  const [, first = '', second = ''] = mapped;
  const high = Number.parseInt(first, 16);
  const low = Number.parseInt(second, 16);
  return [high >> 8, high & 255, low >> 8, low & 255].join('.');
}

const refreshCookieName = '__Secure-rt';
const refreshTokenFormat = /^[A-Za-z0-9_-]{43}$/u;

function readRefreshToken(cookie: string | undefined) {
  const entries = (cookie ?? '')
    .split(';')
    .map((item) => item.trim())
    .filter((item) => item.split('=', 1)[0] === refreshCookieName);
  if (entries.length !== 1) return;
  const token = entries[0]?.slice(refreshCookieName.length + 1);
  if (token && refreshTokenFormat.test(token)) return token;
}

function sendAccess(reply: FastifyReply, body: unknown) {
  const { refreshToken, refreshExpiresAt, ...access } =
    identityInternalAccess.parse(body);
  if (!refreshTokenFormat.test(refreshToken))
    throw new Error('Refresh token từ Identity không hợp lệ.');
  const expires = refreshExpiresAt
    ? `; Expires=${new Date(refreshExpiresAt).toUTCString()}`
    : '';
  return reply
    .header(
      'set-cookie',
      `${refreshCookieName}=${refreshToken}; HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth${expires}`,
    )
    .send(identityAccess.parse(access));
}

export function registerProxyRoutes(
  server: Parameters<ServiceDefinition['routes']>[0],
  {
    call,
    authenticate,
    rateLimit,
    permissions,
    publicOrigin,
    trustedPeers,
    webhookMaxBodyBytes,
  }: GatewayProxy,
) {
  const peers = new BlockList();
  for (const peer of trustedPeers) {
    const [ip = '', prefix] = peer.split('/');
    const type = isIP(ip) === 6 ? 'ipv6' : 'ipv4';
    if (prefix === undefined) peers.addAddress(ip, type);
    else peers.addSubnet(ip, Number(prefix), type);
  }

  function trustedSource(request: FastifyRequest) {
    const peer = request.raw.socket.remoteAddress;
    if (!peer || !peers.check(peer, isIP(peer) === 6 ? 'ipv6' : 'ipv4')) return;
    const source = header(request, 'cf-connecting-ip');
    if (source && isIP(source) && !source.includes('%')) return source;
  }

  function clientIp(request: FastifyRequest) {
    return quotaIp(trustedSource(request) ?? request.raw.socket.remoteAddress);
  }

  const { register, login, refresh, sessions, revoke } = identityGatewayRoutes;

  server.addHook('onRequest', async (request) => {
    delete request.headers[actingAccountHeader];
  });

  const expose: ExposeRoute = (
    definition,
    handler,
    p1 = false,
    prepare,
    scope = server,
    bodyLimit,
  ) => {
    const permission = definition.route.permission;
    const accessRequired =
      permission !== 'PUBLIC' && permission !== 'REFRESH_SESSION';
    scope.route({
      method: definition.method,
      url: definition.path,
      exposeHeadRoute: false,
      ...(bodyLimit && { bodyLimit }),
      config: { permission, ...(prepare && { logFailureContext: false }) },
      ...(prepare && {
        errorHandler(error, request, reply) {
          if (error.statusCode === 400)
            return reply
              .code(400)
              .type('application/problem+json')
              .send(p1Failure('p1.invalid_request'));
          return server.errorHandler(error, request, reply);
        },
      }),
      async onRequest(request, reply) {
        void reply.header('cache-control', 'no-store');
        const guest = 'guest' in definition && definition.guest === true;
        if (guest) {
          void reply.header('x-robots-tag', 'noindex');
        }
        const wait = rateLimit.beforeAuth(clientIp(request), guest);
        if (wait > 0) return rateLimited(reply, wait);
      },
      async handler(request, reply) {
        try {
          const settings = definition.target === 'settings';
          let prepared = settings ? await prepare?.(request) : undefined;
          const invalidInput = () =>
            reply
              .code(400)
              .type('application/problem+json')
              .send(p1Failure('p1.invalid_request'));
          if (settings && prepare && !prepared) return invalidInput();
          const authorization = header(request, 'authorization');
          const token = accessRequired
            ? /^Bearer ([^\s,]+)$/iu.exec(authorization ?? '')?.[1]
            : undefined;
          const sensitive =
            definition.method !== 'GET' || permission !== 'OWN_SESSION';
          const principal = token
            ? await authenticate(token, sensitive)
            : undefined;
          const guest = 'guest' in definition && definition.guest === true;
          const ip = clientIp(request);
          const wait = guest
            ? await rateLimit.afterAuth(ip, undefined, true)
            : await rateLimit.afterAuth(ip, principal?.userId);
          if (wait > 0) return rateLimited(reply, wait);
          if (accessRequired && !principal) return invalidSession(reply);
          if (!settings) prepared = await prepare?.(request);
          if (prepare && !prepared) return invalidInput();
          let actingAccount: string | undefined;
          if (request.headers[actAsHeader] !== undefined) {
            const parsed = actingAccountId.safeParse(
              header(request, actAsHeader),
            );
            if (
              !('actAs' in definition.route) ||
              !definition.route.actAs ||
              !parsed.success
            )
              return invalidInput();
            if (definition.route === p1Routes.createPost) {
              const post = newPost.safeParse(request.body);
              if (!post.success || post.data.anonymous) return invalidInput();
            }
            if (!principal || !permissions)
              throw new Error('Nguồn quyền chưa sẵn sàng.');
            const accountId = parsed.data.toLowerCase();
            if (
              !(await permissions.manager(
                principal.userId,
                accountId,
                request.id,
              ))
            ) {
              const body = p1Failure('gateway.act_as_forbidden');
              return reply
                .code(body.status)
                .type('application/problem+json')
                .send(body);
            }
            actingAccount = accountId;
          }

          if (
            definition.route === p1Routes.createPost &&
            principal &&
            permissions
          ) {
            const parsed = newPost.safeParse(request.body);
            if (!parsed.success) return invalidInput();
            const post = parsed.data;
            const audience = post.audience;
            if (audience && 'spaceId' in audience && audience.spaceId) {
              const result = await permissions.space(
                principal.userId,
                'schoolId' in audience ? audience.schoolId : audience.groupId,
                audience.spaceId,
                request.id,
              );
              if (
                !result?.member ||
                !hasPermission(BigInt(result.permissions), 'VIEW_SPACE') ||
                !hasPermission(BigInt(result.permissions), 'POST') ||
                (post.anonymous &&
                  !hasPermission(
                    BigInt(result.permissions),
                    'POST_ANONYMOUS',
                  )) ||
                (post.mediaIds?.length &&
                  !hasPermission(BigInt(result.permissions), 'ATTACH_MEDIA'))
              ) {
                const problem = p1Failure('p1.forbidden');
                return reply
                  .code(problem.status)
                  .type('application/problem+json')
                  .send(problem);
              }
            }
          }

          if (
            'spacePermission' in definition &&
            definition.spacePermission &&
            principal &&
            permissions
          ) {
            const groupId = prepared?.params?.id;
            const spaceId =
              prepared?.params?.[definition.spacePermission.spaceParam];
            if (!groupId || !spaceId) return invalidInput();
            const result = await permissions.space(
              principal.userId,
              groupId,
              spaceId,
              request.id,
            );
            const code = !result?.member
              ? 'p1.not_found'
              : !hasPermission(
                    BigInt(result.permissions),
                    definition.spacePermission.flag,
                  )
                ? 'p1.forbidden'
                : undefined;
            if (code) {
              const body = p1Failure(code);
              return reply
                .code(body.status)
                .type('application/problem+json')
                .send(body);
            }
          }
          if (permission === 'SYSTEM_ADMIN' && authorization) {
            const access = await call('identity', p1Routes.adminAccess, {
              authorization,
              requestId: request.id,
            });
            if (!access.ok) {
              await access.body?.cancel();
              if (access.status === 401) return invalidSession(reply);
              throw new Error('Không kiểm tra được quyền quản trị.');
            }
            const { systemAdmin, verified } = identityAdminAccess.parse(
              await access.json(),
            );
            if (!systemAdmin)
              return problem(
                reply,
                403,
                'p1.forbidden',
                'Thiếu quyền quản trị',
              );
            if (!verified)
              return problem(
                reply,
                403,
                'p1.reauth_required',
                'Cần xác thực lại bằng MFA',
              );
          }
          return await handler(
            request,
            reply,
            async (options, upstream) => {
              const idempotencyKey = header(request, 'idempotency-key');
              const target = upstream?.target ?? definition.target;
              const response = await call(
                target,
                upstream ?? definition.route,
                {
                  ...prepared,
                  ...options,
                  requestId: request.id,
                  ...(!upstream &&
                    actingAccount && { actingAccountId: actingAccount }),
                  ...(idempotencyKey && { idempotencyKey }),
                  ...(accessRequired && authorization && { authorization }),
                },
              );
              if (response.status === 304 && target === 'campus')
                return response;
              if (!response.ok) {
                const json: unknown = await response.json();
                const schema =
                  target === 'settings'
                    ? settingsProblem
                    : p1
                      ? p1Problem
                      : identityProblem;
                const body = schema.parse(json);
                if (response.status !== body.status)
                  throw new Error('Status Identity không khớp hợp đồng.');
                if (
                  body.code === 'identity.rate_limited' ||
                  body.code === 'identity.hash_busy'
                ) {
                  const retry = identityRetryAfterHeaders.parse({
                    'retry-after': response.headers.get('retry-after'),
                  });
                  void reply.header('retry-after', retry['retry-after']);
                }
                void reply
                  .code(body.status)
                  .type('application/problem+json')
                  .send(body);
              }
              return response;
            },
            principal?.userId,
          );
        } catch {
          if (prepare) {
            return reply
              .code(503)
              .type('application/problem+json')
              .send(p1Failure('p1.unavailable'));
          }
          return problem(
            reply,
            503,
            p1 ? 'p1.unavailable' : 'identity.unavailable',
            'Dịch vụ tạm thời không khả dụng',
          );
        }
      },
    });
  };

  function withSource(request: FastifyRequest, reply: FastifyReply) {
    const source = trustedSource(request);
    if (!source) invalidRequest(reply);
    return source;
  }

  expose(register, async (request, reply, send) => {
    const body = identityRegistration.safeParse(request.body);
    if (!body.success) return invalidRequest(reply);
    const source = withSource(request, reply);
    if (!source) return reply;
    const response = await send({
      body: identityInternalRegistration.parse({ ...body.data, source }),
    });
    if (!response.ok) return reply;
    if (response.status !== 202) {
      await response.body?.cancel();
      throw new Error('Status đăng ký không hợp lệ.');
    }
    return reply
      .code(202)
      .send(identityRequestAccepted.parse(await response.json()));
  });

  expose(
    identityGatewayRoutes.signupInvites,
    async (request, reply, send, userId) => {
      const input = signupInviteRequest.safeParse(request.body);
      if (!input.success || !userId)
        return reply
          .code(400)
          .type('application/problem+json')
          .send(p1Failure('p1.invalid_request'));
      const schoolId = input.data.schoolId.toLowerCase();
      const response = await call('community', communityRoutes.audienceKeys, {
        query: { userId, includeDetails: 'true' },
        requestId: request.id,
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error('Không đọc được tư cách thành viên trường.');
      }
      const { keys } = audienceDetails.parse(await response.json());
      if (!keys.includes('school:' + schoolId))
        return reply
          .code(403)
          .type('application/problem+json')
          .send(p1Failure('p1.forbidden'));
      const created = await send({ body: { schoolId } });
      if (!created.ok) return reply;
      if (created.status !== 201) {
        await created.body?.cancel();
        throw new Error('Status mã mời đăng ký không hợp lệ.');
      }
      return reply.code(201).send(signupInviteItem.parse(await created.json()));
    },
    true,
  );

  expose(login, async (request, reply, send) => {
    const body = identityLogin.safeParse(request.body);
    if (!body.success) return invalidRequest(reply);
    const source = withSource(request, reply);
    if (!source) return reply;
    const response = await send({
      body: identityInternalLogin.parse({ ...body.data, source }),
    });
    return response.ok ? sendAccess(reply, await response.json()) : reply;
  });

  expose(refresh, async (request, reply, send) => {
    if (header(request, 'origin') !== publicOrigin)
      return invalidSession(reply);
    const refreshToken = readRefreshToken(header(request, 'cookie'));
    if (!refreshToken) return invalidSession(reply);
    const response = await send({
      body: identityInternalRefresh.parse({ refreshToken }),
    });
    return response.ok ? sendAccess(reply, await response.json()) : reply;
  });

  const recoveryRoutes = [
    [
      identityGatewayRoutes.resendOtp,
      identityEmailRequest,
      identityInternalEmailRequest,
      202,
    ],
    [
      identityGatewayRoutes.requestPasswordReset,
      identityEmailRequest,
      identityInternalEmailRequest,
      202,
    ],
    [
      identityGatewayRoutes.verifyEmail,
      identityOtpConfirmation,
      identityInternalOtpConfirmation,
      204,
    ],
    [
      identityGatewayRoutes.confirmPasswordReset,
      identityPasswordReset,
      identityInternalPasswordReset,
      204,
    ],
  ] as const;
  for (const [route, publicBody, internalBody, status] of recoveryRoutes) {
    expose(route, async (request, reply, send) => {
      void reply.header('referrer-policy', 'no-referrer');
      const body = publicBody.safeParse(request.body);
      if (!body.success) return invalidRequest(reply);
      const source = withSource(request, reply);
      if (!source) return reply;
      const response = await send({
        body: internalBody.parse({ ...body.data, source }),
      });
      if (!response.ok) return reply;
      if (response.status !== status) {
        await response.body?.cancel();
        throw new Error('Unexpected Identity response status');
      }
      if (status === 204) return reply.code(204).send();
      return reply
        .code(202)
        .send(identityRequestAccepted.parse(await response.json()));
    });
  }

  expose(sessions, async (request, reply, send) => {
    const query = identitySessionQuery.safeParse(request.query);
    if (!query.success) return invalidRequest(reply);
    const { cursor } = query.data;
    const response = await send(cursor === undefined ? {} : { cursor });
    return response.ok
      ? reply.send(identitySessionList.parse(await response.json()))
      : reply;
  });

  expose(revoke, async (request, reply, send) => {
    const params = identitySessionParams.safeParse(request.params);
    if (!params.success) return invalidRequest(reply);
    const response = await send(params.data);
    if (!response.ok) return reply;
    if (response.status !== 204) {
      await response.body?.cancel();
      throw new Error('Status thu hồi không hợp lệ.');
    }
    return reply.code(204).send();
  });

  expose(identityGatewayRoutes.mfaStart, async (_request, reply, send) => {
    const response = await send({ body: { hasScopedStaffPermission: false } });
    return response.ok
      ? reply.send(identityTotpEnrollment.parse(await response.json()))
      : reply;
  });
  expose(identityGatewayRoutes.mfaConfirm, async (request, reply, send) => {
    const input = identityTotpConfirmation.safeParse(request.body);
    if (!input.success) return invalidRequest(reply);
    const response = await send({
      body: identityInternalTotpConfirmation.parse({
        ...input.data,
        hasScopedStaffPermission: false,
      }),
    });
    return response.ok
      ? reply.send(identityRecoveryCodes.parse(await response.json()))
      : reply;
  });
  expose(identityGatewayRoutes.mfaVerify, async (request, reply, send) => {
    const input = identityMfaProof.safeParse(request.body);
    if (!input.success) return invalidRequest(reply);
    const response = await send({ body: input.data });
    if (!response.ok) return reply;
    if (response.status !== 204) {
      await response.body?.cancel();
      throw new Error('Status xác thực lại không hợp lệ.');
    }
    return reply.code(204).send();
  });

  registerP1Proxies(expose, call);
  registerGuestProxies(expose, call);
  registerCommunityProxies(expose, call);
  registerSettingsProxies(expose);
  registerModerationProxies(expose);
  registerMessagingProxies(expose);
  registerCampusProxies(expose);
  registerNotificationProxies(expose);
  registerEmailProxies(server, expose, webhookMaxBodyBytes);
  registerMediaProxies(expose, call);
}
