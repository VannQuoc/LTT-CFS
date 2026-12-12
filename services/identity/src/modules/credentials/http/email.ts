import {
  emailRoutes,
  notificationEmailDelivery,
  notificationUnsubscribeInput,
  resendWebhookInput,
} from '@ltt/contracts';
import {
  authorizedCaller,
  identityJson,
  p1FailureResponse as failure,
} from '../../sessions/http/internal-auth.js';
import type { VerifyService } from '../../sessions/http/internal-auth.js';
import {
  verifyResendWebhook,
  verifyUnsubscribe,
} from '../infrastructure/email-signatures.js';
import type { EmailDelivery } from '../infrastructure/email-delivery.js';

export function createEmailHandlers(options: {
  verifyService: VerifyService;
  secret?: string;
  key: string;
  store: EmailDelivery;
  toleranceSeconds(): number;
  deliver(
    input: Parameters<EmailDelivery['deliver']>[0],
  ): ReturnType<EmailDelivery['deliver']>;
}) {
  type Route = (typeof emailRoutes)[keyof typeof emailRoutes];
  const handler =
    (route: Route, run: (body: unknown) => Response | Promise<Response>) =>
    async (request: Request, serviceToken: string) => {
      try {
        if (
          !(await authorizedCaller(options.verifyService, serviceToken, route))
        )
          return failure('p1.invalid_session');
        return await run(await request.json().catch(() => null));
      } catch {
        return failure('p1.unavailable');
      }
    };
  return {
    [emailRoutes.webhook.path]: handler(emailRoutes.webhook, async (body) => {
      const input = resendWebhookInput.safeParse(body);
      if (!input.success || !options.secret)
        return failure('p1.invalid_request');
      const tolerance = options.toleranceSeconds();
      const raw = verifyResendWebhook(
        input.data,
        options.secret,
        Math.floor(Date.now() / 1000),
        tolerance,
      );
      if (
        !raw ||
        !(await options.store.recordWebhook(
          raw,
          input.data.id,
          Number(input.data.timestamp) + tolerance + 1,
        ))
      )
        return failure('p1.invalid_request');
      return identityJson({ ok: true });
    }),
    [emailRoutes.verifyUnsubscribe.path]: handler(
      emailRoutes.verifyUnsubscribe,
      (body) => {
        const input = notificationUnsubscribeInput.safeParse(body);
        const recipient =
          input.success &&
          verifyUnsubscribe(
            input.data.token,
            options.key,
            Math.floor(Date.now() / 1000),
          );
        return recipient
          ? identityJson(recipient)
          : failure('p1.invalid_request');
      },
    ),
    [emailRoutes.deliver.path]: handler(emailRoutes.deliver, async (body) => {
      const input = notificationEmailDelivery.safeParse(body);
      if (!input.success) return failure('p1.invalid_request');
      return identityJson({ status: await options.deliver(input.data) });
    }),
  };
}
