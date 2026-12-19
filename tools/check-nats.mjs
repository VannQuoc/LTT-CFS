import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(
  new URL('../packages/service-kit/package.json', import.meta.url),
);
const {
  connect,
  nkeys,
  nkeyAuthenticator,
} = require('@nats-io/transport-node');
const { jetstream } = require('@nats-io/jetstream');
const { Kvm } = require('@nats-io/kv');
const folder = mkdtempSync(join(tmpdir(), 'ltt-nats-'));
const name = 'ltt-nats-' + process.pid;
const serverImage = 'nats:2.12.4-alpine';
const cliImage = 'natsio/nats-box:0.19.2';
const seedFile = (role) => join(folder, 'nats_' + role);
const docker = (...args) =>
  execFileSync('docker', args, { cwd: root, encoding: 'utf8' }).trim();

async function verify(endpoint) {
  const dial = (role) => {
    const seed = readFileSync(seedFile(role));
    return connect({
      servers: endpoint,
      timeout: 3000,
      authenticator: nkeyAuthenticator(seed),
      inboxPrefix: '_INBOX.' + nkeys.fromSeed(seed).getPublicKey(),
    });
  };
  const settings = await dial('settings');
  try {
    const sample = await dial('sample');
    try {
      const admin = await dial('admin');
      try {
        const keys = await new Kvm(admin).open('keys');
        await keys.put('signing', '{"keys":[]}');
        await keys.put('other', '{}');
        const reader = await new Kvm(settings).open('keys', {
          allow_direct: true,
        });
        assert.deepEqual((await reader.get('signing')).json(), { keys: [] });
        await assert.rejects(reader.get('other'), /permission/i);
        await assert.rejects(reader.put('signing', 'write'), /permission/i);
        await assert.rejects(
          sample.request('$JS.API.DIRECT.GET.KV_keys.$KV.keys.signing', '', {
            timeout: 2000,
          }),
          /permission/i,
        );
        assert.deepEqual((await keys.get('signing')).json(), { keys: [] });
        const prefs = await new Kvm(settings).open('uprefs');
        await prefs.status();
        await prefs.put('probe', 'value');
        const status = await new Kvm(settings).open('svcstat');
        await status.put('svcstat.settings.probe', '{}');
        const statusKeys = [];
        for await (const key of await status.keys('svcstat.>'))
          statusKeys.push(key);
        assert.deepEqual(statusKeys, ['svcstat.settings.probe']);
        assert.equal((await status.get(statusKeys[0])).string(), '{}');
        await verifyErasurePermissions(dial);
        const content = await dial('content');
        try {
          const kv = new Kvm(content);
          const configuration = await kv.open('cfg');
          await configuration.status();
          const signing = await kv.open('keys', { allow_direct: true });
          assert.deepEqual((await signing.get('signing')).json(), { keys: [] });
          await assert.rejects(signing.get('other'), /permission/i);
          for (const subject of [
            '$KV.cfg.probe',
            'evt.identity.session.revoked.v1',
          ]) {
            await assert.rejects(
              content.request(subject, 'write', { timeout: 2000 }),
              /permission/i,
            );
          }
        } finally {
          await content.close();
        }
        const community = await dial('community');
        try {
          const kv = new Kvm(community);
          const configuration = await kv.open('cfg');
          await configuration.status();
          const signing = await kv.open('keys', { allow_direct: true });
          assert.deepEqual((await signing.get('signing')).json(), { keys: [] });
          await assert.rejects(signing.get('other'), /permission/i);
          assert.equal(
            (
              await (
                await kv.open('uprefs', { allow_direct: true })
              ).get('probe')
            ).string(),
            'value',
          );
          await assert.rejects(
            community.request('$KV.uprefs.probe', 'write', { timeout: 2000 }),
            /permission/i,
          );
          await prefs.purge('probe');
          assert.notEqual((await prefs.get('probe'))?.operation, 'PUT');
          for (const subject of [
            'evt.community.permissions.changed.v1',
            'evt.community.manager.changed.v1',
            'evt.community.audience.changed.v1',
          ]) {
            assert.equal(
              (await jetstream(community).publish(subject, '{}')).stream,
              'EVENTS',
            );
          }
          for (const subject of [
            '$KV.cfg.probe',
            'evt.identity.session.revoked.v1',
            'evt.community.unapproved.v1',
          ]) {
            await assert.rejects(
              community.request(subject, 'write', { timeout: 2000 }),
              /permission/i,
            );
          }
        } finally {
          await community.close();
        }
      } finally {
        await admin.close();
      }
      const cfg = await new Kvm(settings).open('cfg');
      await cfg.status();
      await cfg.put('probe', 'value');
      assert.equal((await cfg.get('probe')).string(), 'value');
      assert.equal(
        (
          await jetstream(settings).publish(
            'evt.settings.value.changed.v1',
            '{}',
          )
        ).stream,
        'EVENTS',
      );

      const js = jetstream(sample);
      assert.equal(
        (await js.publish('evt.sample.record.changed.v1', '{}')).stream,
        'EVENTS',
      );
      const consumer = await js.consumers.get('EVENTS', 'sample-records');
      const message = await consumer.next({ expires: 1000 });
      assert.equal(message?.subject, 'evt.sample.record.changed.v1');
      message.ack();
      await sample.flush();

      for (const subject of [
        '$KV.cfg.probe',
        '$KV.svcstat.svcstat.settings.probe',
        'evt.settings.value.changed.v1',
      ]) {
        await assert.rejects(
          sample.request(subject, 'write', { timeout: 2000 }),
          /permission/i,
        );
      }
      assert.equal((await cfg.get('probe')).string(), 'value');
    } finally {
      await sample.close();
    }
  } finally {
    await settings.close();
  }
}

async function verifyErasurePermissions(dial) {
  const erased = 'evt.identity.user.erased.v1';
  const logged = 'evt.identity.erasure.logged.v1';
  const contentDone = 'evt.content.user.erasure.completed.v1';
  const settingsDone = 'evt.settings.user.erasure.completed.v1';
  const communityDone = 'evt.community.user.erasure.completed.v1';
  const mediaDone = 'evt.media.user.erasure.completed.v1';
  const mediaPublished = 'evt.content.post.media_published.v1';
  const notificationDone = 'evt.notification.user.erasure.completed.v1';
  const moderationDone = 'evt.moderation.user.erasure.completed.v1';
  const caseOpened = 'evt.moderation.case.opened.v1';
  const contentExpired = 'evt.content.item.expired.v1';
  const caseClosed = 'evt.moderation.case.closed.v1';
  const contentActivity = [
    'evt.content.comment.created.v1',
    'evt.content.mention.created.v1',
    'evt.content.reply.created.v1',
    'evt.content.reaction.added.v1',
    'evt.content.post.removed.v1',
    'evt.content.post.deleted.v1',
  ];
  const audienceChanged = 'evt.community.audience.changed.v1';
  const signupSchool = 'evt.identity.signup.school-granted.v1';
  const studentVerified = 'evt.identity.student.verified.v1';
  const communityActivity = [
    'evt.community.follow.created.v1',
    'evt.community.friend.requested.v1',
    'evt.community.friend.accepted.v1',
    'evt.community.join.approved.v1',
    'evt.community.join.rejected.v1',
  ];
  const campusDone = 'evt.campus.user.erasure.completed.v1';
  const campusMedia = [
    'evt.campus.place.media.published.v1',
    'evt.campus.place.media.removed.v1',
  ];
  const campusActivity = [
    'evt.campus.place.contribution.approved.v1',
    'evt.campus.place.contribution.rejected.v1',
    'evt.campus.timetable.published.v1',
  ];
  const moderationActivity = ['evt.moderation.appeal.decided.v1'];
  const messagingDone = 'evt.messaging.user.erasure.completed.v1';
  const messagingMedia = [
    'evt.messaging.message.sent.v1',
    'evt.messaging.message.recalled.v1',
    'evt.messaging.message.purged.v1',
  ];
  const messagingActivity = [
    ...messagingMedia,
    'evt.messaging.receipt.changed.v1',
    'evt.messaging.conversation.changed.v1',
  ];
  const roles = {
    identity: {
      consumers: {
        'identity-erasure-completions': [
          contentDone,
          communityDone,
          settingsDone,
          moderationDone,
          campusDone,
          messagingDone,
          notificationDone,
          mediaDone,
        ],
        'identity-erasure-ledger': [logged],
      },
      publishes: [erased, logged, signupSchool, studentVerified],
    },
    content: {
      consumers: {
        'content-user-erasure': [erased],
        'content-moderation-closed': [caseClosed],
        'content-audience': [audienceChanged],
      },
      publishes: [
        contentDone,
        contentExpired,
        mediaPublished,
        ...contentActivity,
      ],
    },
    community: {
      consumers: {
        'community-user-erasure': [erased],
        'community-signup-school': [signupSchool, studentVerified],
      },
      publishes: [communityDone, audienceChanged, ...communityActivity],
    },
  };
  roles.settings = {
    consumers: { 'settings-user-erasure': [erased] },
    publishes: [settingsDone],
  };
  roles.moderation = {
    consumers: { 'moderation-user-erasure': [erased] },
    publishes: [moderationDone, caseOpened, caseClosed, ...moderationActivity],
  };
  roles.campus = {
    consumers: { 'campus-events': [erased, caseClosed] },
    publishes: [campusDone, ...campusActivity, ...campusMedia],
  };
  roles.messaging = {
    consumers: {
      'messaging-user-erasure': [erased],
      'messaging-moderation': [caseClosed],
    },
    publishes: [messagingDone, ...messagingActivity],
  };
  const offlineMessage = 'evt.realtime.message.offline.v1';
  roles.realtime = {
    consumers: {
      'realtime-messaging': messagingActivity.filter(
        (subject) => !subject.includes('.purged.'),
      ),
      'realtime-offline': [messagingMedia[0]],
    },
    publishes: [offlineMessage],
  };
  roles.notification = {
    consumers: {
      'notification-events': [erased, caseClosed, offlineMessage],
      'notification-activity': [
        ...contentActivity,
        ...communityActivity,
        ...moderationActivity,
        ...campusActivity,
      ],
    },
    publishes: [notificationDone],
  };
  roles.media = {
    consumers: {
      'media-events': [
        erased,
        mediaPublished,
        contentExpired,
        'evt.content.post.deleted.v1',
        caseOpened,
        caseClosed,
        ...campusMedia,
        ...messagingMedia,
      ],
    },
    publishes: [mediaDone],
  };
  const exportRequested = 'evt.identity.export.requested.v1';
  const exportCompleted = [];
  roles.identity.publishes.push(exportRequested);
  for (const [service, policy] of Object.entries(roles)) {
    if (service === 'identity' || service === 'realtime') continue;
    const completion = 'evt.' + service + '.user.export.completed.v1';
    exportCompleted.push(completion);
    policy.publishes.push(completion);
    policy.consumers[service + '-user-export'] = [exportRequested];
  }
  roles.identity.consumers['identity-export-completions'] = exportCompleted;
  const consumers = Object.values(roles).flatMap(({ consumers }) =>
    Object.keys(consumers),
  );
  for (const [role, policy] of Object.entries(roles)) {
    const connection = await dial(role);
    try {
      const js = jetstream(connection);
      for (const subject of [
        erased,
        logged,
        contentDone,
        communityDone,
        settingsDone,
        moderationDone,
        notificationDone,
        campusDone,
        messagingDone,
        mediaDone,
        mediaPublished,
        caseOpened,
        caseClosed,
        contentExpired,
        exportRequested,
        ...exportCompleted,
        ...messagingActivity,
        offlineMessage,
        ...contentActivity,
        audienceChanged,
        signupSchool,
        studentVerified,
        ...communityActivity,
        ...moderationActivity,
        ...campusActivity,
        ...campusMedia,
      ]) {
        if (policy.publishes.includes(subject))
          assert.equal((await js.publish(subject, '{}')).stream, 'EVENTS');
        else
          await assert.rejects(
            connection.request(subject, '{}', { timeout: 2000 }),
            /permission/i,
          );
      }
      for (const consumer of consumers) {
        if (Object.hasOwn(policy.consumers, consumer)) {
          await js.consumers.get('EVENTS', consumer);
        } else {
          for (const api of ['INFO', 'MSG.NEXT']) {
            await assert.rejects(
              connection.request(
                `$JS.API.CONSUMER.${api}.EVENTS.${consumer}`,
                '',
                { timeout: 2000 },
              ),
              /permission/i,
            );
          }
        }
      }
    } finally {
      await connection.close();
    }
  }
  for (const [role, policy] of Object.entries(roles)) {
    const connection = await dial(role);
    try {
      for (const [consumer, receives] of Object.entries(policy.consumers)) {
        const durable = await jetstream(connection).consumers.get(
          'EVENTS',
          consumer,
        );
        for (const subject of receives) {
          const message = await durable.next({ expires: 1000 });
          assert.equal(message?.subject, subject);
          assert.equal(await message.ackAck(), true);
        }
        assert.equal(await durable.next({ expires: 1000 }), null);
      }
    } finally {
      await connection.close();
    }
  }
  const realtime = await dial('realtime');
  const identity = await dial('identity');
  try {
    const userUpdate = 'rt.user.c38b0421-8027-43a0-b0d6-eeba3a228f42';
    const sessionRevoked = 'evt.identity.session.revoked.v1';
    for (const [sender, subject] of [
      [realtime, userUpdate],
      [identity, sessionRevoked],
    ]) {
      const incoming = realtime.subscribe(subject, { max: 1, timeout: 2000 });
      await realtime.flush();
      sender.publish(subject, '{}');
      await sender.flush();
      for await (const message of incoming)
        assert.equal(message.subject, subject);
    }
    await assert.rejects(
      identity.request(userUpdate, '{}', { timeout: 2000 }),
      /permission/i,
    );
    await assert.rejects(
      realtime.request(sessionRevoked, '{}', { timeout: 2000 }),
      /permission/i,
    );
  } finally {
    await Promise.all([realtime.close(), identity.close()]);
  }
}

let networkCreated = false;
let containerCreated = false;
try {
  cpSync(join(root, 'ops/nats'), folder, { recursive: true });
  const config = readFileSync(join(folder, 'server.conf'), 'utf8');
  // Verify the same server policy and JetStream limits as profile M.
  const env = ['-e', 'NATS_MAX_MEMORY=48MB', '-e', 'NATS_MAX_STORE=4GB'];
  for (const role of [
    'admin',
    'sample',
    'settings',
    'gateway',
    'identity',
    'content',
    'community',
    'moderation',
    'notification',
    'media',
    'campus',
    'messaging',
    'realtime',
  ]) {
    const pair = nkeys.createUser();
    const key = pair.getPublicKey();
    writeFileSync(seedFile(role), pair.getSeed(), { mode: 0o600 });
    env.push('-e', 'NATS_' + role.toUpperCase() + '_PUB=' + key);
    env.push(
      '-e',
      'NATS_' + role.toUpperCase() + '_INBOX=_INBOX.' + key + '.>',
    );
  }
  // A fresh container filesystem holds all JetStream test data.
  writeFileSync(
    join(folder, 'server.conf'),
    config.replace('/data/jetstream', '/tmp/jetstream'),
  );
  docker('network', 'create', name);
  networkCreated = true;
  docker(
    'run',
    '-d',
    '--name',
    name,
    '--network',
    name,
    '--network-alias',
    'nats',
    '-p',
    '127.0.0.1::4222',
    ...env,
    '--mount',
    'type=bind,src=' + join(folder, 'server.conf') + ',dst=/test.conf,readonly',
    serverImage,
    '-c',
    '/test.conf',
  );
  containerCreated = true;
  const port = docker('port', name, '4222/tcp').split(':').at(-1);
  for (let retry = 0; ; retry++) {
    try {
      docker(
        'exec',
        name,
        'wget',
        '-qO',
        '/dev/null',
        'http://127.0.0.1:8222/healthz?js-enabled-only=true',
      );
      break;
    } catch (error) {
      if (retry >= 15) throw error;
      await delay(1000);
    }
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    docker(
      'run',
      '--rm',
      '--network',
      name,
      '--mount',
      'type=bind,src=' + folder + ',dst=/tmp/bootstrap,readonly',
      '--entrypoint',
      '/bin/sh',
      cliImage,
      '/tmp/bootstrap/apply.sh',
    );
  }
  await verify('nats://127.0.0.1:' + port);
  console.log('NATS provisioning is repeatable and service ACLs are enforced.');
} finally {
  if (containerCreated) docker('rm', '-f', name);
  if (networkCreated) docker('network', 'rm', name);
  rmSync(folder, { recursive: true, force: true });
}
