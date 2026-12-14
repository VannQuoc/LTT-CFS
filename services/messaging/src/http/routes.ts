import {
  messagingNotificationRecipients,
  messagingNotificationQuery,
  messagingNotificationResult,
  messagingRoutes,
  p1Failure,
  realtimeRoutes,
  realtimeEventAudienceRoute,
  realtimeEventAudienceInput,
  realtimeEventAudience,
  realtimeTypingAudienceRoute,
  realtimeTypingAudienceInput,
  realtimeUsers,
  storyDirectMessageInput,
  storyDirectMessageRoute,
} from '@ltt/contracts';
import type {
  createAccessTokenVerifier,
  createServiceTokenVerifier,
  ServiceDefinition,
} from '@ltt/service-kit';
import type { z } from 'zod';
import type { ServiceDatabase } from '@ltt/db-kit';
import {
  realtimeAudience,
  realtimeChanges,
} from '../infrastructure/realtime.js';
import { MessagingFailure } from '../infrastructure/store.js';
import type { MessagingStore } from '../infrastructure/store.js';

export function registerMessagingRoutes(
  server: Parameters<ServiceDefinition['routes']>[0],
  createStore: (requestId: string) => MessagingStore,
  verifyService: ReturnType<typeof createServiceTokenVerifier>,
  verifyAccess: ReturnType<typeof createAccessTokenVerifier>,
  enabled: () => boolean,
  pageSize: () => number,
  db: ServiceDatabase,
  syncSize: () => number,
) {
  function register<P, Q, B, R>(
    route: {
      method: 'GET' | 'POST' | 'PATCH';
      path: `/internal/${string}`;
      permission: string;
      params: z.ZodType<P>;
      query: z.ZodType<Q>;
      body: z.ZodType<B>;
      result: z.ZodType<R>;
    },
    handle: (
      store: MessagingStore,
      actor: string,
      params: P,
      query: Q,
      body: B,
      sessionId: string,
    ) => Promise<unknown>,
  ) {
    server.route({
      method: route.method,
      url: route.path,
      exposeHeadRoute: false,
      config: { permission: route.permission, logFailureContext: false },
      async handler(request, reply) {
        void reply.header('cache-control', 'no-store');
        try {
          const token = request.headers['x-service-token'];
          const access = /^Bearer ([^\s,]+)$/iu.exec(
            request.headers.authorization ?? '',
          )?.[1];
          const caller =
            typeof token === 'string' && (await verifyService(token, route));
          const actor =
            caller === 'gateway' && access && (await verifyAccess(access));
          if (!actor) throw new MessagingFailure('p1.invalid_session');
          if (!enabled()) throw new MessagingFailure('p1.not_found');
          const params = route.params.safeParse(request.params ?? {});
          const query = route.query.safeParse(request.query ?? {});
          const body = route.body.safeParse(request.body ?? {});
          if (
            !params.success ||
            !query.success ||
            !body.success ||
            (route.method === 'GET' && request.body !== undefined)
          )
            throw new MessagingFailure('p1.invalid_request');
          return reply.send(
            route.result.parse(
              await handle(
                createStore(request.id),
                actor.userId.toLowerCase(),
                params.data,
                query.data,
                body.data,
                actor.sessionId,
              ),
            ),
          );
        } catch (error) {
          const body = p1Failure(
            error instanceof MessagingFailure ? error.code : 'p1.unavailable',
          );
          return reply
            .code(body.status)
            .type('application/problem+json')
            .send(body);
        }
      },
    });
  }

  function number(raw: string, max: number) {
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value > max)
      throw new MessagingFailure('p1.invalid_request');
    return value;
  }
  function page(raw: string | undefined) {
    const max = pageSize();
    return raw === undefined ? max : number(raw, max);
  }
  // Giới hạn lưu trữ của seq PostgreSQL INT32.
  const maxSeq = 2147483647;
  register(messagingRoutes.list, (store, actor, _, query) =>
    store.list(
      actor,
      page(query.limit),
      query.cursor,
      query.archived === 'true',
    ),
  );
  register(messagingRoutes.create, (store, actor, _, __, body) =>
    store.create(actor, body),
  );
  register(messagingRoutes.detail, (store, actor, { conversationId }) =>
    store.detail(actor, conversationId),
  );
  register(
    messagingRoutes.messages,
    (store, actor, { conversationId }, query) =>
      store.messages(
        actor,
        conversationId,
        page(query.limit),
        query.before === undefined ? undefined : number(query.before, maxSeq),
        query.after === undefined ? undefined : number(query.after, maxSeq),
      ),
  );
  register(messagingRoutes.send, (store, actor, { conversationId }, _, body) =>
    store.send(actor, conversationId, body),
  );
  register(
    messagingRoutes.recall,
    (store, actor, { conversationId, messageId }) =>
      store.recall(actor, conversationId, messageId),
  );
  register(
    messagingRoutes.image,
    (store, actor, { conversationId, messageId }) =>
      store.image(actor, conversationId, messageId),
  );
  register(
    messagingRoutes.openOnce,
    (store, actor, { conversationId, messageId }, _query, _body, sessionId) =>
      store.openOnce(actor, sessionId, conversationId, messageId),
  );
  register(
    messagingRoutes.receipt,
    (store, actor, { conversationId }, _, body) =>
      store.receipt(actor, conversationId, body),
  );
  register(messagingRoutes.receipts, (store, actor, { conversationId }) =>
    store.receipts(actor, conversationId),
  );
  register(
    messagingRoutes.preferences,
    (store, actor, { conversationId }, _, body) =>
      store.preferences(actor, conversationId, body),
  );
  register(
    messagingRoutes.decision,
    (store, actor, { conversationId }, _, { accept }) =>
      store.decision(actor, conversationId, accept),
  );
  register(messagingRoutes.leave, (store, actor, { conversationId }) =>
    store.leave(actor, conversationId),
  );
  register(realtimeRoutes.sync, (_store, actor, _params, { since }) => {
    const cursor = Number(since);
    if (!Number.isSafeInteger(cursor))
      throw new MessagingFailure('p1.invalid_request');
    return realtimeChanges(db, actor, cursor, syncSize());
  });
  for (const route of [
    realtimeEventAudienceRoute,
    realtimeTypingAudienceRoute,
  ]) {
    server.route({
      method: route.method,
      url: route.path,
      config: { permission: route.permission, logFailureContext: false },
      async handler(request, reply) {
        void reply.header('cache-control', 'no-store');
        try {
          const token = request.headers['x-service-token'];
          if (
            typeof token !== 'string' ||
            (await verifyService(token, route)) !== 'realtime'
          )
            throw new MessagingFailure('p1.invalid_session');
          if (route === realtimeEventAudienceRoute) {
            const input = realtimeEventAudienceInput.safeParse(request.body);
            if (!input.success)
              throw new MessagingFailure('p1.invalid_request');
            return realtimeEventAudience.parse(
              await realtimeAudience(db, input.data.eventId),
            );
          }
          const input = realtimeTypingAudienceInput.safeParse(request.body);
          if (!input.success) throw new MessagingFailure('p1.invalid_request');
          return realtimeUsers.parse(
            await createStore(request.id).typingAudience(
              input.data.actorId,
              input.data.conversationId,
            ),
          );
        } catch (error) {
          const body = p1Failure(
            error instanceof MessagingFailure ? error.code : 'p1.unavailable',
          );
          return reply
            .code(body.status)
            .type('application/problem+json')
            .send(body);
        }
      },
    });
  }
  server.post(
    storyDirectMessageRoute.path,
    {
      config: {
        permission: storyDirectMessageRoute.permission,
        logFailureContext: false,
      },
    },
    async (request, reply) => {
      void reply.header('cache-control', 'no-store');
      try {
        const token = request.headers['x-service-token'];
        if (
          typeof token !== 'string' ||
          (await verifyService(token, storyDirectMessageRoute)) !== 'content'
        )
          throw new MessagingFailure('p1.invalid_session');
        if (!enabled()) throw new MessagingFailure('p1.not_found');
        const parsed = storyDirectMessageInput.safeParse(request.body);
        if (!parsed.success) throw new MessagingFailure('p1.invalid_request');
        const { actorId, recipientId, storyId, interaction } = parsed.data;
        const store = createStore(request.id);
        const conversation = await store.create(actorId, {
          type: 'direct',
          userId: recipientId,
        });
        const reactions = {
          like: '👍',
          love: '❤️',
          haha: '😂',
          wow: '😮',
          sad: '😢',
          angry: '😠',
        };
        const content =
          interaction.kind === 'reply'
            ? interaction.text
            : reactions[interaction.reaction];
        const message = await store.send(actorId, conversation.id, {
          kind: 'text',
          clientMessageId: interaction.clientMessageId,
          text: `${content}\n/story/${storyId}`,
        });
        return { conversationId: conversation.id, messageId: message.id };
      } catch (error) {
        const body = p1Failure(
          error instanceof MessagingFailure ? error.code : 'p1.unavailable',
        );
        return reply
          .code(body.status)
          .type('application/problem+json')
          .send(body);
      }
    },
  );
  server.route({
    method: messagingNotificationRecipients.method,
    url: messagingNotificationRecipients.path,
    exposeHeadRoute: false,
    config: {
      permission: messagingNotificationRecipients.permission,
      logFailureContext: false,
    },
    async handler(request, reply) {
      void reply.header('cache-control', 'no-store');
      try {
        const token = request.headers['x-service-token'];
        const caller =
          typeof token === 'string' &&
          (await verifyService(token, messagingNotificationRecipients));
        if (caller !== 'notification' && caller !== 'realtime')
          throw new MessagingFailure('p1.invalid_session');
        const query = messagingNotificationQuery.safeParse(request.query);
        if (!query.success) throw new MessagingFailure('p1.invalid_request');
        return messagingNotificationResult.parse(
          await createStore(request.id).notificationRecipients(
            query.data.messageId,
          ),
        );
      } catch (error) {
        const body = p1Failure(
          error instanceof MessagingFailure ? error.code : 'p1.unavailable',
        );
        return reply
          .code(body.status)
          .type('application/problem+json')
          .send(body);
      }
    },
  });
}
