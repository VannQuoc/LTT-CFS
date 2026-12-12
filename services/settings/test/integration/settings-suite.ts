import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import { permissionBit, settingsRoutes } from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { DatabaseFactory } from '@ltt/db-kit';
import {
  accessTokenPublicJwk,
  createLogger,
  createServiceApp,
  createServiceTokenSigner,
  createServiceTokenVerifier,
  NatsSettingsTransport,
  SettingsClient,
} from '@ltt/service-kit';
import { p0Fixture } from '@ltt/testing';
import { jetstream, jetstreamManager } from '@nats-io/jetstream';
import { Kvm } from '@nats-io/kv';
import { connect } from '@nats-io/transport-node';
import { expect, it, vi } from 'vitest';
import { createSettingsService } from '../../src/app.module.js';
import { emailRoutes } from '@ltt/contracts';

const pem = (pair: { privateKey: KeyObject }) =>
  pair.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();

export function settingsIntegration(openDatabase: DatabaseFactory) {
  it('applies permission and lock rules, versions, three KV buckets and erasure', async () => {
    await using cleanup = new AsyncDisposableStack();
    const keys = generateKeyPairSync('ed25519');
    const serviceKey = generateKeyPairSync('ed25519');
    const identity = generateKeyPairSync('ed25519');
    const signGateway = createServiceTokenSigner('gateway', pem(keys));
    const gatewayJwk = {
      ...accessTokenPublicJwk(keys.publicKey),
      kid: JSON.parse(
        Buffer.from(
          signGateway('settings').split('.')[0] ?? '',
          'base64url',
        ).toString(),
      ).kid as string,
    };
    const admin = randomUUID();
    const stale = randomUUID();
    const member = randomUUID();
    const schoolAdmin = randomUUID();
    const groupAdmin = randomUUID();
    const school = randomUUID();
    const otherSchool = randomUUID();
    const group = randomUUID();
    const groupElsewhere = randomUUID();
    const options = {
      ...(await p0Fixture(
        cleanup,
        'settings',
        new URL('../../src/db/migrations/', import.meta.url),
      )),
      EXPORT_STORE: undefined,
      OPERATOR_ID: randomUUID(),
      SETTINGS_RECONCILE_MS: 60_000,
      SERVICE_SIGNING_KEY: pem(serviceKey),
      IDENTITY_ORIGIN: undefined,
      COMMUNITY_ORIGIN: undefined,
      CONSUMER_MAX_DELIVER: 10,
      CONSUMER_RETRY_MS: 100,
    };
    const forbidden = openDatabase(options.forbiddenDatabaseOptions);
    try {
      await expect(forbidden.execute(sql`SELECT 1`)).rejects.toMatchObject({
        code: '42501',
      });
    } finally {
      await forbidden.close();
    }
    const db = openDatabase(options.databaseOptions);
    cleanup.defer(() => db.close());
    const nc = await connect({ servers: options.NATS_URL });
    cleanup.defer(() => nc.close());
    const manager = await jetstreamManager(nc);
    await manager.streams.add({ name: 'EVENTS', subjects: ['evt.>'] });
    await manager.consumers.add('EVENTS', {
      durable_name: 'settings-user-erasure',
      filter_subject: 'evt.identity.user.erased.v1',
      ack_policy: 'explicit',
    });
    const kv = new Kvm(nc);
    const cfg = await kv.create('cfg');
    const feat = await kv.create('feat');
    const uprefs = await kv.create('uprefs');
    const svcstat = await kv.create('svcstat');
    await (
      await kv.create('keys')
    ).put(
      'signing',
      JSON.stringify({
        keys: [gatewayJwk, accessTokenPublicJwk(identity.publicKey)],
      }),
    );
    const logger = createLogger('silent');
    const verifyIdentityCall = createServiceTokenVerifier(
      'identity',
      async () => serviceKey.publicKey,
    );
    const verifyCommunityCall = createServiceTokenVerifier(
      'community',
      async () => serviceKey.publicKey,
    );
    const jwt = (user: string) => {
      const encode = (part: object) =>
        Buffer.from(JSON.stringify(part)).toString('base64url');
      const iat = Math.floor(Date.now() / 1000);
      const claims = {
        iss: 'identity',
        aud: 'ltt',
        sub: user,
        iat,
        exp: iat + 60,
        sid: randomUUID(),
        jti: randomUUID(),
      };
      const body =
        encode({
          alg: 'EdDSA',
          typ: 'access+jwt',
          kid: accessTokenPublicJwk(identity.publicKey).kid,
        }) +
        '.' +
        encode(claims);
      return (
        body +
        '.' +
        sign(null, Buffer.from(body), identity.privateKey).toString('base64url')
      );
    };
    vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
      const headers = new Headers(init.headers);
      const token = headers.get('x-service-token') ?? '';
      if (url.hostname === 'identity') {
        expect(
          await verifyIdentityCall(token, {
            method: 'GET',
            path: '/internal/v1/admin/access',
          }),
        ).toBe('settings');
        const part = headers.get('authorization')?.split('.')[1] ?? '';
        const actor = JSON.parse(Buffer.from(part, 'base64url').toString())
          .sub as string;
        return Response.json({
          systemAdmin: actor === admin || actor === stale,
          verified: actor === admin,
        });
      }
      expect(
        await verifyCommunityCall(token, {
          method: 'GET',
          path: '/internal/v1/community/permissions',
        }),
      ).toBe('settings');
      expect(url.searchParams.get('includeScope')).toBe('true');
      const user = url.searchParams.get('userId');
      const scope = url.searchParams.get('groupId');
      const isSchool = scope === school || scope === otherSchool;
      const permissions =
        user === schoolAdmin && scope === school
          ? permissionBit.MANAGE_SCHOOL_SETTINGS
          : user === groupAdmin && (scope === group || scope === groupElsewhere)
            ? permissionBit.MANAGE_GROUP
            : 0n;
      return Response.json({
        member: true,
        permissions: permissions.toString(),
        scope: {
          type: isSchool ? 'school' : 'club',
          schoolId: scope === groupElsewhere ? otherSchool : school,
        },
      });
    });
    cleanup.defer(() => {
      vi.unstubAllGlobals();
    });
    const app = await createServiceApp(
      createSettingsService(options, db, logger),
      logger,
    );
    cleanup.defer(() => app.close());
    const client = new SettingsClient(
      new NatsSettingsTransport(
        () => connect({ servers: options.NATS_URL, reconnect: false }),
        100,
      ),
      { reader: 'web', appEnv: 'dev' },
    );
    cleanup.defer(() => client.stop());
    await client.start();
    expect((await app.server.inject('/health/ready')).statusCode).toBe(200);
    const request = (user: string, url: string, payload?: object) =>
      app.server.inject({
        method: payload ? 'PUT' : 'GET',
        url,
        headers: {
          authorization: 'Bearer ' + jwt(user),
          'x-service-token': signGateway('settings'),
        },
        ...(payload && { payload }),
      });
    const change = (
      user: string,
      scope: string,
      key: string,
      version: number,
      mutation: object,
    ) =>
      request(user, '/internal/v1/admin/settings/' + scope + '/values/' + key, {
        version,
        mutation,
      });
    const set = (value: unknown, locked = false) => ({
      action: 'set',
      value,
      locked,
      reason: 'kiểm thử',
      confirmed: true,
    });
    const banner = 'ops.maintenance.banner';
    expect(
      (await change(admin, 'platform', 'community.role.maxPerGroup', 0, set(1)))
        .statusCode,
    ).toBe(400);
    expect(
      (await change(member, 'platform', banner, 0, set('a'))).statusCode,
    ).toBe(403);
    expect(
      (await change(stale, 'platform', banner, 0, set('a'))).json().code,
    ).toBe('p1.reauth_required');
    expect(
      (await change(admin, 'platform', banner, 0, set('a'))).statusCode,
    ).toBe(200);
    await vi.waitFor(() => expect(client.get(banner)).toBe('a'), {
      timeout: 2000,
    });
    expect(
      (await change(admin, 'platform', banner, 0, set('b'))).json().code,
    ).toBe('p1.conflict');
    expect(
      (await change(admin, 'platform', banner, 1, set('b'))).statusCode,
    ).toBe(200);
    const exported = await request(admin, settingsRoutes.platform.export.path);
    expect(exported.json().yaml).toContain(
      'format: 1\noverrides:\n  "ops.maintenance.banner": {"value":"b","locked":false}\neffective:\n',
    );
    const history = await request(
      admin,
      settingsRoutes.platform.history.path + '?limit=1&key=' + banner,
    );
    expect(history.json()).toMatchObject({
      items: [
        { version: 2, actorId: admin, oldValue: 'a', override: { value: 'b' } },
      ],
      nextCursor: expect.any(String),
    });
    expect(
      (
        await request(
          admin,
          settingsRoutes.platform.history.path +
            '?cursor=' +
            history.json().nextCursor,
        )
      ).json().items,
    ).toMatchObject([{ version: 1 }]);
    expect(
      (
        await change(admin, 'platform', banner, 2, {
          action: 'rollback',
          version: 1,
        })
      ).statusCode,
    ).toBe(200);

    const edits = await Promise.all([
      change(
        admin,
        'platform',
        'media.scanner.sensitiveThreshold',
        0,
        set(0.8),
      ),
      change(
        admin,
        'platform',
        'media.scanner.restrictedThreshold',
        0,
        set(0.75),
      ),
    ]);
    expect(edits.map((res) => res.statusCode).sort()).toEqual([200, 400]);
    const [sensitiveVersion, restrictedVersion] = edits.map((res) =>
      res.statusCode === 200 ? 1 : 0,
    );
    const batch = settingsRoutes.platform.batch.path;
    const postBatch = (changes: object[]) =>
      app.server.inject({
        method: 'POST',
        url: batch,
        payload: { changes },
        headers: {
          authorization: 'Bearer ' + jwt(admin),
          'x-service-token': signGateway('settings'),
        },
      });
    const sensitive = 'media.scanner.sensitiveThreshold';
    const restricted = 'media.scanner.restrictedThreshold';
    const thresholds = [
      { key: sensitive, version: sensitiveVersion, mutation: set(0.9) },
      { key: restricted, version: restrictedVersion, mutation: set(0.95) },
    ];
    expect(
      (
        await postBatch([
          thresholds[0] ?? {},
          { ...thresholds[1], mutation: set(0.8) },
        ])
      ).statusCode,
    ).toBe(400);
    expect((await postBatch(thresholds)).statusCode).toBe(200);
    const anonymous = 'group.posts.anonymous';
    expect(
      (await change(groupAdmin, 'school/' + school, anonymous, 0, set(true)))
        .statusCode,
    ).toBe(403);
    expect(
      (
        await change(
          schoolAdmin,
          'school/' + otherSchool,
          anonymous,
          0,
          set(true),
        )
      ).statusCode,
    ).toBe(403);
    expect(
      (await change(member, 'group/' + group, anonymous, 0, set(true)))
        .statusCode,
    ).toBe(403);
    expect(
      (await change(groupAdmin, 'group/' + group, anonymous, 0, set(true)))
        .statusCode,
    ).toBe(200);
    expect(
      (
        await change(
          schoolAdmin,
          'school/' + school,
          anonymous,
          0,
          set(false, true),
        )
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await change(groupAdmin, 'group/' + group, anonymous, 1, set(true))
      ).json().code,
    ).toBe('p1.conflict');
    expect(
      (
        await change(
          groupAdmin,
          'group/' + groupElsewhere,
          anonymous,
          0,
          set(true),
        )
      ).statusCode,
    ).toBe(200);
    const registry = await request(
      groupAdmin,
      settingsRoutes.group.registry.path.replace(':scopeId', group),
    );
    expect(registry.statusCode).toBe(200);
    const registryBody = registry.json();
    for (const category of registryBody.tree)
      for (const subgroup of category.groups)
        for (const key of subgroup.keys)
          expect(registryBody.items).toContainEqual(
            expect.objectContaining({
              key,
              category: category.category,
              group: subgroup.group,
              groupLabel: subgroup.groupLabel,
            }),
          );
    expect(
      registryBody.tree
        .flatMap((category: { groups: { keys: string[] }[] }) =>
          category.groups.flatMap(({ keys }) => keys),
        )
        .sort(),
    ).toEqual(
      registryBody.items.map((item: { key: string }) => item.key).sort(),
    );
    expect(registry.json().items).toContainEqual(
      expect.objectContaining({
        key: anonymous,
        effective: false,
        source: 'school',
        lockedBy: 'school',
        version: 1,
      }),
    );
    expect(
      (await change(admin, 'platform', 'auth.google', 0, set(false, true)))
        .statusCode,
    ).toBe(200);
    expect(
      (
        await change(
          schoolAdmin,
          'school/' + school,
          'auth.google',
          0,
          set(true),
        )
      ).statusCode,
    ).toBe(409);
    expect(
      (await change(admin, 'platform', 'auth.google', 1, { action: 'delete' }))
        .statusCode,
    ).toBe(200);
    expect(
      (
        await change(
          schoolAdmin,
          'school/' + school,
          'auth.google',
          0,
          set(true),
        )
      ).statusCode,
    ).toBe(200);

    await svcstat.put(
      'svcstat.test.one',
      JSON.stringify({
        service: 'test',
        instance: 'one',
        version: '1.0.0',
        applied: { [banner]: 3 },
        providers: { email: true },
      }),
    );
    await svcstat.put(
      'svcstat.test.two',
      JSON.stringify({
        service: 'test',
        instance: 'two',
        version: '1.0.0',
        applied: {},
        providers: { secret: 'leak' },
      }),
    );
    expect(
      (await request(admin, settingsRoutes.status.path)).json(),
    ).toMatchObject({
      environment: 'dev',
      instances: [{ instance: 'one', providers: { email: true } }],
    });
    const prefs = settingsRoutes.putPreferences.path;
    const mentionEmail = 'notification.email.mention';
    const commentEmail = 'notification.email.comment';
    expect((await request(admin, prefs)).json().effective[mentionEmail]).toBe(
      false,
    );
    expect(
      (
        await request(admin, prefs, {
          version: 0,
          values: { 'privacy.allowMentions': 'strangers' },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await request(admin, prefs, {
          version: 0,
          values: {
            [mentionEmail]: true,
            [commentEmail]: true,
            'privacy.allowMentions': 'friends',
          },
        })
      ).statusCode,
    ).toBe(200);
    const unsubscribe = {
      method: 'POST',
      url: emailRoutes.unsubscribe.path,
      headers: { 'x-service-token': signGateway('settings') },
      payload: { recipient: admin, type: 'mention' },
    } as const;
    expect(
      (await app.server.inject({ ...unsubscribe, headers: {} })).statusCode,
    ).toBe(401);
    expect((await app.server.inject(unsubscribe)).statusCode).toBe(204);
    expect((await app.server.inject(unsubscribe)).statusCode).toBe(204);
    expect((await uprefs.get(admin))?.json()).toMatchObject({
      version: 2,
      values: {
        [mentionEmail]: false,
        [commentEmail]: true,
        'privacy.allowMentions': 'friends',
      },
    });
    expect(
      (await change(admin, 'platform', mentionEmail, 0, set(true))).statusCode,
    ).toBe(200);
    expect(
      (await request(groupAdmin, prefs)).json().effective[mentionEmail],
    ).toBe(true);
    expect(
      (
        await app.server.inject({
          ...unsubscribe,
          payload: { recipient: groupAdmin, type: 'mention' },
        })
      ).statusCode,
    ).toBe(204);
    expect(
      (await request(groupAdmin, prefs)).json().effective[mentionEmail],
    ).toBe(false);
    const warn = 'safety.sensitive.warn';
    const scopedPrefs = prefs + '?schoolId=' + school;
    expect(
      (await request(member, prefs, { version: 0, values: { [warn]: false } }))
        .statusCode,
    ).toBe(200);
    expect(
      (await change(schoolAdmin, 'school/' + school, warn, 0, set(true, true)))
        .statusCode,
    ).toBe(200);
    expect((await request(member, scopedPrefs)).json()).toMatchObject({
      effective: { [warn]: true },
      lockedBy: { [warn]: 'school' },
    });
    expect(
      (
        await request(groupAdmin, scopedPrefs, {
          version: 0,
          values: { [warn]: false },
        })
      ).statusCode,
    ).toBe(409);
    const privacy = 'privacy.privateAccount';
    expect((await request(member, prefs)).json().effective[privacy]).toBe(
      false,
    );
    expect(
      (
        await request(member, prefs, {
          version: 0,
          values: { [banner]: 'wrong scope' },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await request(member, prefs, {
          version: 1,
          values: { [privacy]: true },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await request(member, prefs, {
          version: 0,
          values: { [privacy]: false },
        })
      ).statusCode,
    ).toBe(409);
    expect((await request(groupAdmin, prefs)).json().effective[privacy]).toBe(
      false,
    );
    await vi.waitFor(
      async () => {
        expect((await cfg.get(banner + '.platform'))?.json()).toMatchObject({
          value: 'a',
          version: 3,
        });
        expect(
          (await feat.get(anonymous + '.school.' + school))?.json(),
        ).toMatchObject({ value: false, locked: true, version: 1 });
        expect((await uprefs.get(member))?.json()).toMatchObject({
          values: { [privacy]: true },
          version: 2,
        });
        for (const table of ['config_values', 'feature_values', 'user_prefs']) {
          expect(
            await db.execute(
              sql`SELECT 1 FROM ${sql.identifier(table)} WHERE version <> kv_synced_version`,
            ),
          ).toEqual([]);
        }
      },
      { timeout: 5000 },
    );

    const erasure = JSON.stringify({
      event_id: randomUUID(),
      entity_id: member,
      version: 1,
      payload: { userId: member },
    });
    const js = jetstream(nc);
    await js.publish('evt.identity.user.erased.v1', erasure);
    await js.publish('evt.identity.user.erased.v1', erasure);
    await vi.waitFor(
      async () => {
        expect(
          await db.execute(
            sql`SELECT * FROM user_prefs WHERE user_id = ${member}`,
          ),
        ).toEqual([]);
        expect((await uprefs.get(member))?.operation).not.toBe('PUT');
        expect(
          await db.execute(
            sql`SELECT 1 FROM outbox WHERE subject = 'settings.user.erasure.completed.v1' AND published_at IS NOT NULL`,
          ),
        ).toHaveLength(1);
        expect(
          (await manager.consumers.info('EVENTS', 'settings-user-erasure'))
            .ack_floor.consumer_seq,
        ).toBe(2);
      },
      { timeout: 5000 },
    );
    expect(
      (
        await request(member, prefs, {
          version: 0,
          values: { [privacy]: true },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      await db.execute(
        sql`SELECT 1 FROM settings_history WHERE actor_id = ${admin}`,
      ),
    ).not.toEqual([]);
  }, 180_000);
}
