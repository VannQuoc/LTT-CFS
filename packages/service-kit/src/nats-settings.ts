import { setTimeout as delay } from 'node:timers/promises';
import {
  configSections,
  featureSections,
  settingsUpdate,
  userPreferenceRow,
} from '@ltt/contracts';
import type { SettingScope, SettingsWireUpdate } from '@ltt/contracts';
import { JetStreamApiCodes, JetStreamApiError } from '@nats-io/jetstream';
import { Kvm, KvWatchInclude } from '@nats-io/kv';
import type { KV, KvEntry } from '@nats-io/kv';
import type { NatsConnection } from '@nats-io/transport-node';
import type {
  SettingsEvent,
  SettingsTransport,
  SettingsUpdate,
} from './settings-client.js';

const sections = { cfg: configSections, feat: featureSections };
export type SettingsBucket = keyof typeof sections;
type BucketReader = { bucket: SettingsBucket; key: string[] };

export function settingsKvKey(address: {
  key: string;
  scope: string;
  scopeId?: string | undefined;
}) {
  return address.scopeId
    ? `${address.key}.${address.scope}.${address.scopeId}`
    : `${address.key}.${address.scope}`;
}

function subscriptions(reader: string): BucketReader[] {
  return (Object.keys(sections) as SettingsBucket[]).flatMap((bucket) => {
    const key = sections[bucket].flatMap((section) =>
      Object.entries(section.entries).flatMap(([name, definition]) =>
        definition.readers.includes(reader)
          ? definition.scopes.flatMap((scope: SettingScope) =>
              scope === 'user'
                ? []
                : [
                    settingsKvKey({
                      key: name,
                      scope,
                      scopeId: scope === 'platform' ? undefined : '*',
                    }),
                  ],
            )
          : [],
      ),
    );
    return key.length ? [{ bucket, key }] : [];
  });
}

function decode(entry: KvEntry): SettingsWireUpdate | undefined {
  if (entry.operation !== 'PUT') return;
  try {
    const result = settingsUpdate.safeParse(entry.json());
    if (result.success && settingsKvKey(result.data) === entry.key)
      return result.data;
  } catch {
    // A malformed envelope cannot identify a safe update.
  }
}

export async function writeVersionedKv<T extends { version: number }>(
  bucket: KV,
  key: string,
  row: T,
  signal?: AbortSignal,
): Promise<void> {
  const data = JSON.stringify(row);
  for (;;) {
    signal?.throwIfAborted();
    const previous = await bucket.get(key);
    if (previous?.operation === 'PUT') {
      let version: unknown;
      try {
        version = previous.json<{ version?: unknown }>()?.version;
      } catch {
        // The DB remains authoritative when the stored value is malformed.
      }
      if (
        typeof version === 'number' &&
        Number.isSafeInteger(version) &&
        version >= row.version
      )
        return;
    }
    try {
      // Use the revision even for a native delete marker. Logical deletes are durable PUTs.
      await bucket.put(key, data, { previousSeq: previous?.revision ?? 0 });
      return;
    } catch (error) {
      if (
        !(error instanceof JetStreamApiError) ||
        (error.code !== JetStreamApiCodes.StreamWrongLastSequence &&
          error.code !== JetStreamApiCodes.StreamWrongLastSequenceUnknown)
      )
        throw error;
    }
  }
}

type Connector = () => Promise<NatsConnection>;

export class NatsSettingsTransport implements SettingsTransport {
  readonly #open: Connector;
  readonly #retryMs: number;
  readonly #invalid: () => void;

  // The factory creates a dedicated connection with reconnect:false for each watch generation.
  constructor(
    open: Connector,
    retryMs: number,
    invalid: () => void = () => {},
  ) {
    this.#open = open;
    this.#retryMs = retryMs;
    this.#invalid = invalid;
  }

  connect(
    reader: string,
    receive: (event: SettingsEvent) => void,
    signal: AbortSignal,
  ) {
    const filters = subscriptions(reader);
    if (!filters.length) return Promise.resolve([]);
    const initial = Promise.withResolvers<readonly SettingsUpdate[]>();
    let loaded = false;
    const run = async () => {
      while (!signal.aborted) {
        let nc: NatsConnection | undefined;
        const stop = () => {
          void nc?.close();
        };
        signal.addEventListener('abort', stop, { once: true });
        try {
          nc = await this.#open();
          signal.throwIfAborted();
          await this.#watch(
            nc,
            filters,
            (updates) => {
              if (loaded) receive({ type: 'snapshot', updates });
              else {
                loaded = true;
                initial.resolve(updates);
              }
            },
            receive,
            signal,
          );
        } catch (error) {
          if (!loaded) {
            initial.reject(error);
            return;
          }
        } finally {
          signal.removeEventListener('abort', stop);
          if (loaded && !signal.aborted) receive({ type: 'offline' });
          await nc?.close();
        }
        if (!signal.aborted) await delay(this.#retryMs, undefined, { signal });
      }
    };
    void run().catch(initial.reject);
    if (signal.aborted) initial.reject(signal.reason);
    return initial.promise;
  }

  async #watch(
    nc: NatsConnection,
    filters: BucketReader[],
    snapshot: (updates: SettingsUpdate[]) => void,
    receive: (event: SettingsEvent) => void,
    signal: AbortSignal,
  ) {
    const manager = new Kvm(nc);
    const failed = Promise.withResolvers<never>();
    let active = true;
    let live = false;
    const initial = new Map<string, SettingsWireUpdate>();
    const add = (entry: KvEntry) => {
      if (signal.aborted || !active) return;
      const row = decode(entry);
      if (!row) {
        this.#invalid();
        return;
      }
      if (live) {
        receive({ type: 'update', update: row });
        return;
      }
      const previous = initial.get(entry.key);
      if (!previous || row.version > previous.version)
        initial.set(entry.key, row);
    };
    const load = Promise.all(
      filters.map(async ({ bucket, key }) => {
        const kv = await manager.open(bucket);
        // Establish the live consumer first. Version merge makes overlap with history harmless.
        const watch = await kv.watch({
          key,
          include: KvWatchInclude.UpdatesOnly,
        });
        void (async () => {
          for await (const entry of watch) add(entry);
          throw new Error('NATS KV watch đã đóng.');
        })().catch(failed.reject);
        for await (const entry of await kv.history({ key })) add(entry);
      }),
    );
    const closed = nc.closed().then(() => {
      throw new Error('Kết nối NATS đã đóng.');
    });
    try {
      await Promise.race([load, closed, failed.promise]);
      signal.throwIfAborted();
      live = true;
      snapshot([...initial.values()]);
      initial.clear();
      await Promise.race([closed, failed.promise]);
    } finally {
      active = false;
    }
  }
}

export async function openNatsUserPreferences(connection: NatsConnection) {
  const bucket = await new Kvm(connection).open('uprefs', {
    allow_direct: true,
  });
  return async (userId: string) => {
    const entry = await bucket.get(userId);
    if (entry?.operation !== 'PUT') return;
    const row = userPreferenceRow.parse(entry.json());
    if (row.userId !== userId)
      throw new Error('Chủ sở hữu cài đặt không khớp khoá KV.');
    return row.values;
  };
}
