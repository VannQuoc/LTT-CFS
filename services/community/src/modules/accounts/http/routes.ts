import {
  accountItem,
  accountParams,
  addManager,
  changeManagerRole,
  communityRoutes,
  handle,
  handleParams,
  managerList,
  managerParams,
  myAccount,
  newPageAccount,
  transferOwnership,
  updateMyAccount,
} from '@ltt/contracts';
import type { ServiceDefinition } from '@ltt/service-kit';
import type { z } from 'zod';
import { communityRoute } from '../../../internal-route.js';
import type { CommunityRouteAuth } from '../../../internal-route.js';
import { AccountFailure } from '../application/accounts.js';
import type { AccountLimits, Accounts } from '../application/accounts.js';
import { normaliseHandle } from '../domain/handles.js';

function input<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new AccountFailure('p1.invalid_request');
  return parsed.data;
}

export function registerAccountRoutes(
  server: Parameters<ServiceDefinition['routes']>[0],
  options: CommunityRouteAuth & {
    accounts: Accounts;
    limits(): AccountLimits;
  },
) {
  const { accounts, limits } = options;
  const route = communityRoute(server, options);

  route(communityRoutes.myAccount, async (actor) =>
    myAccount.parse(await accounts.getOrCreateMine(actor, limits().reserved)),
  );
  route(communityRoutes.updateMyAccount, async (actor, request) => {
    const profile = input(updateMyAccount, request.body);
    return myAccount.parse(await accounts.updateMine(actor, profile, limits()));
  });
  route(communityRoutes.accountByHandle, async (_actor, request) => {
    const params = input(handleParams, request.params);
    const normalised = input(handle, normaliseHandle(params.handle));
    return accountItem.parse(await accounts.byHandle(normalised));
  });
  route(communityRoutes.managers, async (actor, request) => {
    const { id } = input(accountParams, request.params);
    return managerList.parse(await accounts.listManagers(actor, id));
  });
  route(communityRoutes.addManager, async (actor, request, reply) => {
    const { id } = input(accountParams, request.params);
    const { userId, role } = input(addManager, request.body);
    await accounts.addManager(actor, id, userId, role, limits().maxManagers);
    return reply.code(204).send();
  });
  route(communityRoutes.changeManagerRole, async (actor, request, reply) => {
    const { id, userId } = input(managerParams, request.params);
    const { role } = input(changeManagerRole, request.body);
    await accounts.changeManagerRole(actor, id, userId, role);
    return reply.code(204).send();
  });
  route(communityRoutes.removeManager, async (actor, request, reply) => {
    const { id, userId } = input(managerParams, request.params);
    await accounts.removeManager(actor, id, userId);
    return reply.code(204).send();
  });
  route(communityRoutes.transferOwnership, async (actor, request, reply) => {
    const { id } = input(accountParams, request.params);
    const { userId } = input(transferOwnership, request.body);
    await accounts.transferOwnership(actor, id, userId);
    return reply.code(204).send();
  });
  route(communityRoutes.createPageAccount, async (_actor, request, reply) => {
    const page = input(newPageAccount, request.body);
    const created = accountItem.parse(
      await accounts.createPage(page, limits().reserved),
    );
    return reply.code(201).send(created);
  });
}
