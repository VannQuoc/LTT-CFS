import { deferred, portOf, startNats } from '@ltt/testing';
import { Kvm } from '@nats-io/kv';
import { connect } from '@nats-io/transport-node';
import type { NatsConnection } from '@nats-io/transport-node';
import { expect, it, vi } from 'vitest';
import {
  NatsSettingsTransport,
  settingsKvKey,
  writeVersionedKv,
} from '../../src/nats-settings.js';
import { SettingsClient } from '../../src/settings-client.js';
import type { SettingsEvent } from '../../src/settings-client.js';

it('tải snapshot, nhận thay đổi, giữ tombstone và tải lại sau khi mất kết nối', async () => {
  const nats = await startNats();
  const clients: NatsConnection[] = [];
  const connectNats = async () => {
    const nc = await connect({ servers: portOf(nats, 4222), reconnect: false });
    clients.push(nc);
    return nc;
  };
  let client: SettingsClient | undefined;
  const resume = deferred<void>();
  try {
    const publisher = await connectNats();
    const manager = new Kvm(publisher);
    const cfg = await manager.create('cfg');
    await manager.create('feat');
    const row = { key: 'ops.maintenance.banner', scope: 'platform' } as const;
    const key = settingsKvKey(row);
    await writeVersionedKv(cfg, key, { ...row, version: 1, value: 'ban đầu' });

    const received: SettingsEvent[] = [];
    let watching: NatsConnection | undefined;
    const transport = new NatsSettingsTransport(async () => {
      if (watching) await resume.promise;
      watching = await connectNats();
      return watching;
    }, 100);
    client = new SettingsClient(
      {
        connect: (reader, receive, signal) =>
          transport.connect(
            reader,
            (event) => {
              received.push(event);
              receive(event);
            },
            signal,
          ),
      },
      { reader: 'web', appEnv: 'dev' },
    );

    await client.start();
    const value = () => client?.get('ops.maintenance.banner');
    expect(value()).toBe('ban đầu');
    const next = { ...row, version: 2, value: 'đã đổi' };
    await writeVersionedKv(cfg, key, next);
    await vi.waitFor(() => expect(value()).toBe(next.value), {
      timeout: 2_000,
    });
    await watching?.close();
    await vi.waitFor(() =>
      expect(received.some((e) => e.type === 'offline')).toBe(true),
    );
    const deleted = { ...row, version: 3, deleted: true };
    await writeVersionedKv(cfg, key, deleted);
    await writeVersionedKv(cfg, key, next);
    resume.resolve();
    await vi.waitFor(() => expect(value()).toBe(''), { timeout: 2_000 });
    expect(received.some((e) => e.type === 'snapshot')).toBe(true);
    expect((await cfg.get(key))?.json()).toEqual(deleted);
    await Promise.all(
      [4, 6, 5].map((version) =>
        writeVersionedKv(cfg, key, { ...row, version, value: String(version) }),
      ),
    );
    await vi.waitFor(() => expect(value()).toBe('6'), { timeout: 2_000 });
  } finally {
    client?.stop();
    resume.resolve();
    await Promise.all(clients.map((nc) => nc.close()));
    await nats.stop();
  }
}, 120_000);
