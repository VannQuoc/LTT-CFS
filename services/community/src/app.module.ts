import { Academics } from './modules/groups/infrastructure/academic.js';
import { registerAcademicRoutes } from './modules/groups/http/academic-routes.js';
import { runExportParticipant } from '@ltt/service-kit';
import { exportProjection } from './export-projection.js';
import { randomBytes } from 'node:crypto';
import { settingsRegistry } from '@ltt/contracts';
import { openNatsUserPreferences } from '@ltt/service-kit';
import { runOutbox, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import {
  createAccessTokenVerifier,
  createEventPublisher,
  createNatsConnector,
  createServiceTokenVerifier,
  decodeOutboxEvent,
  NatsSettingsTransport,
  openNatsServiceTokenKeys,
  runDurableConsumer,
  SettingsClient,
} from '@ltt/service-kit';
import type { createLogger, ServiceDefinition } from '@ltt/service-kit';
import type { env } from './env.js';
import { communityEventSender } from './change-events.js';
import {
  grantSignupSchool,
  signupSchoolConsumer,
} from './modules/groups/infrastructure/signup-school-grants.js';
import {
  registerAccountRoutes,
  registerManagerPermissionRoute,
} from './modules/accounts/http/routes.js';
import { Accounts } from './modules/accounts/application/accounts.js';
import { generateHandle } from './modules/accounts/domain/handles.js';
import {
  findManagerPermission,
  PgAccounts,
} from './modules/accounts/infrastructure/pg-accounts.js';
import { PgProfiles } from './modules/accounts/infrastructure/pg-profiles.js';
import { registerGuestShares } from './modules/accounts/http/guest-shares.js';
import { guestShares } from './modules/accounts/infrastructure/pg-guest-shares.js';
import { capabilities } from './modules/accounts/domain/account-types.js';
import { Groups } from './modules/groups/application/groups.js';
import { registerGroupRoutes } from './modules/groups/http/routes.js';
import { registerMembershipRoutes } from './modules/groups/http/memberships.js';
import { registerCampusClasses } from './modules/groups/http/campus-classes.js';
import { PgGroups } from './modules/groups/infrastructure/pg-groups.js';
import { Management } from './modules/management/application/management.js';
import { registerManagementRoutes } from './modules/management/http/routes.js';
import { PgManagement } from './modules/management/infrastructure/pg-management.js';
import { managementPolicy } from './modules/management/infrastructure/policy.js';
import { Relations } from './modules/relations/application/relations.js';
import type { RelationLimit } from './modules/relations/application/relations.js';
import { registerRelationRoutes } from './modules/relations/http/routes.js';
import { PgRelations } from './modules/relations/infrastructure/pg-relations.js';
import { registerMentionLookup } from './modules/relations/http/mention-lookup.js';
import { registerMessagingPeers } from './modules/relations/http/messaging-peers.js';
import { registerNotificationRecipientRoute } from './modules/relations/http/notification-recipient.js';
import { registerAudienceRoutes } from './modules/audience/http/routes.js';
import { PgAudience } from './modules/audience/infrastructure/pg-audience.js';
import { registerPermissionRoutes } from './modules/permissions/http/routes.js';
import { registerSearchRoutes } from './modules/search/http/routes.js';
import { communitySearch } from './modules/search/infrastructure/pg-search.js';
import { communityRoute } from './internal-route.js';
import { PgPermissionSnapshots } from './modules/permissions/infrastructure/pg-permissions.js';

import {
  eraseUser,
  erasureConsumer,
} from './modules/erasure/infrastructure/pg-erasure.js';

export const serviceName = 'community';

export function createCommunityService(
  options: ReturnType<typeof env.read>,
  database: ServiceDatabase,
  logger: ReturnType<typeof createLogger>,
): ServiceDefinition {
  const open = createNatsConnector(options);
  const settings = new SettingsClient(
    new NatsSettingsTransport(() => open(false), options.STARTUP_TIMEOUT_MS),
    {
      reader: serviceName,
      appEnv: options.APP_ENV,
      warn: (event) => logger.log('warn', event),
    },
  );
  const academics = new Academics(database, (key, scope) =>
    settings.get(key, scope),
  );
  let consumer: Promise<void> | undefined;
  let signupSchoolWorker: Promise<void> | undefined;
  let connection: Awaited<ReturnType<typeof open>> | undefined;
  let exportWorker: Promise<void> | undefined;
  const controller = new AbortController();
  const failed = () => logger.log('error', 'service.backgroundFailed');
  let outbox: Promise<void> | undefined;
  let workerStopped = false;
  let userPreferences:
    Awaited<ReturnType<typeof openNatsUserPreferences>> | undefined;
  let keyFor: Awaited<ReturnType<typeof openNatsServiceTokenKeys>> | undefined;
  const findKey = async (kid: string) => {
    if (!keyFor) throw new Error('Nguồn JWKS chưa sẵn sàng.');
    return keyFor(kid);
  };
  function relationSetting(key: RelationLimit): number;
  function relationSetting(
    key: 'privacy.privateAccount',
    context: { user: string },
  ): boolean | undefined | Promise<boolean | undefined>;
  function relationSetting(
    key: RelationLimit | 'privacy.privateAccount',
    context?: { user: string },
  ) {
    if (key === 'privacy.privateAccount') {
      const definition = settingsRegistry[key];
      if (!userPreferences || !context) return definition.failClosedValue;
      return userPreferences(context.user).then((values) => {
        const value = definition.schema.safeParse(
          values && Object.hasOwn(values, key)
            ? values[key]
            : definition.default,
        );
        return value.success ? value.data : definition.failClosedValue;
      });
    }
    return settings.get(key);
  }
  return {
    routes(server) {
      const verifyService = createServiceTokenVerifier(serviceName, findKey);
      const verifyAccess = createAccessTokenVerifier({
        keyFor: findKey,
        issuer: 'identity',
        audience: 'ltt',
      });
      registerAcademicRoutes(
        server,
        { verifyService, verifyAccess },
        academics,
      );
      const accounts = new Accounts(
        new PgAccounts(database),
        () => generateHandle(randomBytes),
        () => settings.get('community.handle.creationAttempts'),
      );
      const profiles = new PgProfiles(
        database,
        async (userId) => {
          if (!userPreferences) return;
          const preferences = await userPreferences(userId);
          const profile = settingsRegistry['privacy.profileVisibility'];
          const links = settingsRegistry['privacy.socialLinksVisibility'];
          const visibility = profile.schema.safeParse(
            preferences?.['privacy.profileVisibility'] ?? profile.default,
          );
          const socialLinks = links.schema.safeParse(
            preferences?.['privacy.socialLinksVisibility'] ?? links.default,
          );
          const schoolInfo = settingsRegistry['privacy.schoolInfoVisibility'];
          const showCohort = settingsRegistry['privacy.showCohort'];
          const cohort = showCohort.schema.safeParse(
            preferences?.['privacy.showCohort'] ?? showCohort.default,
          );
          const academicVisibility = schoolInfo.schema.safeParse(
            preferences?.['privacy.schoolInfoVisibility'] ?? schoolInfo.default,
          );
          if (visibility.success && socialLinks.success)
            return {
              visibility: visibility.data,
              socialLinks: socialLinks.data,
              cohort: cohort.success ? cohort.data : showCohort.failClosedValue,
              schoolInfo: academicVisibility.success
                ? academicVisibility.data
                : 'self',
            };
        },
        () => settings.get('profile.socialLinks'),
        (user) => academics.read(user),
      );
      registerGuestShares(
        server,
        { verifyAccess, verifyService },
        guestShares(database),
        profiles,
        () => settings.get('web.guest.shareTtlHours'),
      );
      registerAccountRoutes(server, {
        accounts,
        academics,
        profiles,
        verifyService,
        verifyAccess,
        limits: () => ({
          reserveDays: settings.get('community.handle.reserveDays'),
          reserved: settings.get('community.handle.reserved'),
          displayNameMaxLength: settings.get(
            'community.profile.displayNameMaxLength',
          ),
          bioMaxLength: settings.get('community.profile.bioMaxLength'),
          maxManagers: settings.get('community.account.maxManagers'),
          ...(settings.get('profile.socialLinks') && {
            socialLinks: {
              max: settings.get('profile.socialLinks.max'),
              hosts: settings.get('profile.socialLinks.hosts'),
            },
          }),
        }),
      });
      const groups = new Groups(
        new PgGroups(
          database,
          () => ({
            names: settings.get('community.group.spaceNames'),
            roles: settings.get('community.group.rolePresets'),
            discovery: {
              discoverability: settings.get(
                'community.group.defaultDiscoverability',
              ),
              joinPolicy: settings.get('community.group.defaultJoinPolicy'),
            },
          }),
          async (tx, user, group) => {
            await academics.sync(tx, user, group);
          },
        ),
        settings,
        async (actor) => {
          const account = await accounts.getOrCreateMine(
            actor,
            settings.get('community.handle.reserved'),
          );
          return capabilities(account.type).canJoinGroups;
        },
      );
      registerGroupRoutes(server, { groups, verifyService, verifyAccess });
      registerCampusClasses(server, database, verifyService, (school) =>
        settings.get('campus.timetable.rosterLimit', { school }),
      );
      registerMembershipRoutes(
        server,
        database,
        { verifyService, verifyAccess },
        () => settings.get('community.group.pageSize'),
      );
      const management = new Management(
        new PgManagement(database),
        settings,
        managementPolicy,
      );
      registerManagementRoutes(server, {
        management,
        verifyService,
        verifyAccess,
      });
      registerRelationRoutes(server, {
        relations: new Relations(
          new PgRelations(database),
          { get: relationSetting },
          (actor) =>
            accounts.getOrCreateMine(
              actor,
              settings.get('community.handle.reserved'),
            ),
        ),
        verifyService,
        verifyAccess,
      });
      registerManagerPermissionRoute(
        server,
        verifyService,
        (userId, accountId) =>
          findManagerPermission(database, userId, accountId),
      );
      registerPermissionRoutes(
        server,
        new PgPermissionSnapshots(database),
        verifyService,
      );
      const audience = new PgAudience(database, () =>
        settings.get('feed.followingAuthorsLimit'),
      );
      registerAudienceRoutes(server, audience, verifyService);
      registerSearchRoutes(
        communityRoute(server, { verifyService, verifyAccess }),
        communitySearch(
          database,
          audience,
          async (id) => {
            const key = 'privacy.searchable';
            const definition = settingsRegistry[key];
            if (!userPreferences) return definition.failClosedValue ?? false;
            const values = await userPreferences(id);
            const parsed = definition.schema.safeParse(
              values && Object.hasOwn(values, key)
                ? values[key]
                : definition.default,
            );
            return parsed.success
              ? parsed.data
              : (definition.failClosedValue ?? false);
          },
          () => settings.get('community.search.maxCandidates'),
        ),
        () => settings.get('content.search.maxResults'),
      );
      registerMessagingPeers(
        server,
        database,
        verifyService,
        () => settings.get('messaging.conversation.limits'),
        () => settings.get('realtime.presence.maxSubscriptions'),
        () =>
          Math.max(
            settings.get('content.story.closeFriendsLimit'),
            settings.get('content.story.pageSize'),
            settings.get('content.story.maxPerAuthor'),
          ),
      );
      registerMentionLookup(server, database, verifyService, (userId) => {
        if (!userPreferences) throw new Error('Chưa kết nối uprefs.');
        return userPreferences(userId);
      });
      registerNotificationRecipientRoute(server, database, verifyService);
    },
    async initialize() {
      await database.execute(sql`SELECT 1 FROM accounts, outbox LIMIT 0`);
      connection = await open(true);
      keyFor = await openNatsServiceTokenKeys(connection);
      userPreferences = await openNatsUserPreferences(connection);
      await settings.start();
      if (options.EXPORT_STORE) {
        exportWorker = runExportParticipant(
          connection,
          {
            signal: controller.signal,
            timeout: options.STARTUP_TIMEOUT_MS,
            maxDeliver: Infinity,
            retryMs: options.CONSUMER_RETRY_MS,
            failed,
          },
          options.EXPORT_STORE,
          database,
          'community',
          exportProjection,
        ).catch(() => {
          workerStopped = true;
          failed();
        });
      }
      consumer = runDurableConsumer(connection, {
        signal: controller.signal,
        name: erasureConsumer,
        timeout: options.STARTUP_TIMEOUT_MS,
        maxDeliver: options.CONSUMER_MAX_DELIVER,
        retryMs: options.CONSUMER_RETRY_MS,
        failed,
        handle: (event) => eraseUser(database, event),
      });
      signupSchoolWorker = runDurableConsumer(connection, {
        signal: controller.signal,
        name: signupSchoolConsumer,
        timeout: options.STARTUP_TIMEOUT_MS,
        maxDeliver: options.CONSUMER_MAX_DELIVER,
        retryMs: options.CONSUMER_RETRY_MS,
        failed,
        handle: (event) => grantSignupSchool(database, event, academics),
      }).catch(() => {
        workerStopped = true;
        failed();
      });
      outbox = runOutbox(database, {
        signal: controller.signal,
        batchSize: options.OUTBOX_BATCH_SIZE,
        pollMs: options.OUTBOX_POLL_MS,
        decode: decodeOutboxEvent,
        send: communityEventSender(
          createEventPublisher(connection, options.STARTUP_TIMEOUT_MS),
        ),
        failed,
      }).catch(() => {
        workerStopped = true;
        failed();
      });
    },
    async isReady() {
      if (
        !settings.ready ||
        !connection ||
        connection.isClosed() ||
        workerStopped
      )
        return false;
      await database.execute(sql`SELECT 1`);
      return true;
    },
    async stop() {
      controller.abort();
      await Promise.all([outbox, consumer, signupSchoolWorker]);
      await exportWorker;
      settings.stop();
    },
    async close() {
      try {
        await connection?.close();
      } finally {
        await database.close();
      }
    },
  };
}
