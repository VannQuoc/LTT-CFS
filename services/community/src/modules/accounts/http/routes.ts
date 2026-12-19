import {
  accountItem,
  accountParams,
  addManager,
  changeManagerRole,
  communityRoutes,
  handle,
  handleParams,
  managerList,
  managerPermissionQuery,
  managerPermissionResult,
  managerParams,
  myAccount,
  profileItem,
  profilePostTarget,
  profilePostTargetQuery,
  newPageAccount,
  transferOwnership,
  updateMyAccount,
} from '@ltt/contracts';
import type { ServiceDefinition } from '@ltt/service-kit';
import {
  communityRoute,
  communityServiceRoute,
  routeInput as input,
} from '../../../internal-route.js';
import type { CommunityRouteAuth } from '../../../internal-route.js';
import type { AccountLimits, Accounts } from '../application/accounts.js';
import { normaliseHandle } from '../domain/handles.js';
import type { PgProfiles } from '../infrastructure/pg-profiles.js';

export function registerManagerPermissionRoute(
  server: Parameters<ServiceDefinition['routes']>[0],
  verifyService: CommunityRouteAuth['verifyService'],
  lookup: (userId: string, accountId: string) => Promise<unknown>,
) {
  communityServiceRoute(
    server,
    communityRoutes.managerPermission,
    verifyService,
    async (request) => {
      const { userId, accountId } = input(
        managerPermissionQuery,
        request.query,
      );
      return managerPermissionResult.parse({
        manager: await lookup(userId, accountId),
      });
    },
  );
}

export function registerAccountRoutes(
  server: Parameters<ServiceDefinition['routes']>[0],
  options: CommunityRouteAuth & {
    accounts: Accounts;
    profiles?: Pick<PgProfiles, 'read' | 'postTarget'>;
    academics?: { read(user: string): Promise<object> };
    limits(): AccountLimits;
  },
) {
  const { accounts, limits } = options;
  const route = communityRoute(server, options);
  const { profiles } = options;
  if (profiles) {
    communityServiceRoute(
      server,
      communityRoutes.profilePostTarget,
      options.verifyService,
      async (request) => {
        const params = input(profilePostTargetQuery, request.query);
        return profilePostTarget.parse(
          'id' in params
            ? await profiles.postTarget(params.id, null, true)
            : await profiles.postTarget(params.handle, params.viewerId),
        );
      },
    );
  }

  route(communityRoutes.myAccount, async (actor) =>
    myAccount.parse({
      ...(await accounts.getOrCreateMine(actor, limits().reserved)),
      ...(await options.academics?.read(actor)),
    }),
  );
  route(communityRoutes.updateMyAccount, async (actor, request) => {
    const profile = input(updateMyAccount, request.body);
    return myAccount.parse(await accounts.updateMine(actor, profile, limits()));
  });
  route(communityRoutes.accountByHandle, async (actor, request) => {
    const params = input(handleParams, request.params);
    const normalised = input(handle, normaliseHandle(params.handle));
    return options.profiles
      ? profileItem.parse(await options.profiles.read(normalised, actor))
      : accountItem.parse(await accounts.byHandle(normalised, actor));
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
