import {
  emailPaths,
  emailRoutes,
  notificationEmailRecipient,
  notificationUnsubscribeInput,
  resendWebhookInput,
  resendWebhookBodyCeilingBytes,
  settingsRegistry,
} from '@ltt/contracts';
import type { FastifyRequest, ServiceDefinition } from '@ltt/service-kit';
import type { ExposeRoute } from './p1-proxy-routes.js';

function single(request: FastifyRequest, key: string) {
  const values = request.raw.headersDistinct?.[key];
  if (values) return values.length === 1 ? values[0] : undefined;
  const value = request.headers[key];
  return typeof value === 'string' ? value : undefined;
}

const confirmation =
  '<!doctype html><html lang="vi"><meta charset="utf-8"><title>Hủy nhận email</title>' +
  '<form method="post"><button name="List-Unsubscribe" value="One-Click">Hủy nhận loại thông báo này</button></form></html>';

export function registerEmailProxies(
  server: Parameters<ServiceDefinition['routes']>[0],
  expose: ExposeRoute,
  maxBodyBytes = () => settingsRegistry['email.webhook.maxBodyBytes'].default,
) {
  void server.register(async (scope) => {
    const types = [
      'application/json',
      'application/x-www-form-urlencoded',
      'multipart/form-data',
    ];
    for (const type of types) scope.removeContentTypeParser(type);
    scope.addContentTypeParser(
      types,
      { parseAs: 'buffer', bodyLimit: resendWebhookBodyCeilingBytes },
      (_request, payload, done) => done(null, payload),
    );
    expose(
      {
        path: emailPaths.webhook,
        target: 'identity',
        method: 'POST',
        route: emailRoutes.webhook,
        guest: true,
      },
      async (_request, reply, send) => {
        const response = await send();
        if (!response.ok) return reply;
        await response.body?.cancel();
        return reply.send({ ok: true });
      },
      true,
      (request) => {
        if (
          request.headers['content-type']?.split(';')[0]?.toLowerCase() !==
            'application/json' ||
          !Buffer.isBuffer(request.body) ||
          request.body.byteLength > maxBodyBytes()
        )
          return;
        const parsed = resendWebhookInput.safeParse({
          id: single(request, 'svix-id'),
          timestamp: single(request, 'svix-timestamp'),
          signature: single(request, 'svix-signature'),
          payload: request.body.toString('base64'),
        });
        if (parsed.success) return { body: parsed.data };
      },
      scope,
    );
    const unsubscribe = {
      path: emailPaths.unsubscribe,
      target: 'identity',
      route: emailRoutes.verifyUnsubscribe,
      guest: true,
    } as const;
    expose(
      { ...unsubscribe, method: 'GET' },
      async (_request, reply) =>
        reply
          .header('referrer-policy', 'no-referrer')
          .header(
            'content-security-policy',
            "default-src 'none'; form-action 'self'; frame-ancestors 'none'",
          )
          .type('text/html; charset=utf-8')
          .send(confirmation),
      true,
      (request) =>
        notificationUnsubscribeInput.safeParse(request.query).success
          ? {}
          : undefined,
      scope,
    );
    expose(
      { ...unsubscribe, method: 'POST' },
      async (_request, reply, send) => {
        const verified = await send();
        if (!verified.ok) return reply;
        const body = notificationEmailRecipient.parse(await verified.json());
        const changed = await send({ body }, emailRoutes.unsubscribe);
        if (!changed.ok) return reply;
        await changed.body?.cancel();
        return reply.code(204).send();
      },
      true,
      async (request) => {
        const parsed = notificationUnsubscribeInput.safeParse(request.query);
        const contentType = request.headers['content-type'] ?? '';
        const mime = contentType.split(';')[0]?.toLowerCase();
        if (
          !parsed.success ||
          !Buffer.isBuffer(request.body) ||
          (mime !== 'application/x-www-form-urlencoded' &&
            mime !== 'multipart/form-data')
        )
          return;
        const form = await new Response(new Uint8Array(request.body), {
          headers: { 'content-type': contentType },
        })
          .formData()
          .catch(() => undefined);
        if (
          form &&
          [...form].length === 1 &&
          form.get('List-Unsubscribe') === 'One-Click'
        )
          return { body: parsed.data };
      },
      scope,
    );
  });
}
