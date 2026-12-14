import { randomBytes, randomUUID } from 'node:crypto';
import { enqueue, recordInbox, sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import type { ObjectStore } from '@ltt/object-store';
import { erasureCompletionSubjects, mediaVariantWidths } from '@ltt/contracts';
import type { SettingValue } from '@ltt/contracts';
import type { VideoLimits } from './video.js';
import type { ImageType } from './images.js';
import type { Cdn } from './cdn.js';
import { pmtilesHeaderBytes, pmtilesMime, validPmtiles } from './pmtiles.js';

type Variant = {
  suffix: number;
  width: number;
  height: number;
  extension?: 'mp4' | 'csv' | 'xlsx';
};
type Location = {
  pool_id: 'private' | 'public';
  object_key: string;
  variants: Variant[];
};
export type Asset = Location & {
  id: string;
  owner_account_id: string | null;
  target_id: string | null;
  purpose: string;
  status: 'ticket' | 'queued' | 'ready' | 'rejected' | 'deleted';
  scan_status: 'pending' | 'done' | 'failed' | 'skipped';
  sensitivity: 'none' | 'sensitive' | 'restricted';
  blurhash: string | null;
  expires_at: Date | null;
  hidden: boolean;
  publication_revision: number;
  upload_etag: string | null;
};
type Ticket = {
  object_key: string;
  max_bytes: number;
  content_type: ImageType | 'video/mp4';
  video_school_id: string | null;
  status: 'open' | 'used';
  expired: boolean;
  expires_at: Date;
};
type Storage = Pick<
  ObjectStore,
  | 'presignPut'
  | 'presignGet'
  | 'headObject'
  | 'getObject'
  | 'putObject'
  | 'deleteObject'
  | 'copyObject'
  | 'readStream'
> &
  Partial<Pick<ObjectStore, 'getObjectPrefix'>>;
export type Job = {
  id: string;
  asset_id: string;
  kind: 'process' | 'remove' | 'evidence-remove';
  payload: Location & { upload?: string };
};
export const consumerName = 'media-events';
const mediaKey = () => randomBytes(16).toString('hex');
export const filename = (
  root: string,
  { suffix, extension }: Pick<Variant, 'suffix' | 'extension'>,
) => `${root}/${suffix}.${extension ?? 'webp'}`;

export class MediaError extends Error {
  readonly code: 'p1.invalid_request' | 'p1.not_found' | 'p1.unavailable';
  constructor(code: MediaError['code']) {
    super(code);
    this.code = code;
  }
}

export class PgMedia {
  readonly db: ServiceDatabase;
  readonly stores: Record<'private' | 'public', Storage>;
  readonly buckets: Record<'private' | 'public', string>;
  readonly baseUrl: string;
  readonly cdn: Cdn;
  readonly settings: {
    uploadSeconds(): number;
    maxBytes(): number;
    imageTypes(): ImageType[];
    signedSeconds(): number;
    viewOnceSeconds?: () => number;
    storyTypeBatch?: () => number;
    orphanHours(): number;
    sweepBatchSize(): number;
    expiredGraceMinutes(): number;
    moderatedDays(): number;
    timeoutSeconds(): number;
    pixels(): number;
    edge(): number;
    blurhash(): SettingValue<'media.worker.blurhash'>;
    webp(): SettingValue<'media.worker.webp'>;
    native(): SettingValue<'media.worker.native'>;
    retryMs(): number;
    scannerEnabled(): boolean;
    videoOptionsCacheSeconds?: () => number;
    video?: (school?: string) => VideoLimits & {
      enabled: boolean;
      timeoutMs: number;
    };
  };

  constructor(
    db: ServiceDatabase,
    stores: PgMedia['stores'],
    buckets: PgMedia['buckets'],
    baseUrl: string,
    cdn: Cdn,
    settings: PgMedia['settings'],
  ) {
    this.db = db;
    this.stores = stores;
    this.buckets = buckets;
    this.baseUrl = baseUrl;
    this.cdn = cdn;
    this.settings = settings;
  }

  async ticket(
    owner: string,
    input: { purpose: string; bytes: number; type: ImageType | 'video/mp4' },
    school?: string,
  ) {
    const video =
      input.type === 'video/mp4' ? this.settings.video?.(school) : undefined;
    if (
      !(input.type === 'video/mp4'
        ? input.purpose === 'story' &&
          video?.enabled &&
          input.bytes <= video.maxBytes
        : input.bytes <= this.settings.maxBytes() &&
          this.settings.imageTypes().includes(input.type))
    )
      throw new MediaError('p1.invalid_request');
    const id = randomUUID();
    const key = mediaKey();
    const upload = `uploads/${key}`;
    const seconds = this.settings.uploadSeconds();
    const expiresAt = new Date(Date.now() + seconds * 1000);
    const url = await this.stores.private.presignPut(
      upload,
      input.bytes,
      input.type,
      seconds,
    );
    await this.db.transaction(async (tx) => {
      await this.lockOwner(tx, owner);
      const [erased] = await tx.execute(
        sql`SELECT 1 FROM erased_media_owners WHERE owner_account_id = ${owner}`,
      );
      if (erased) throw new MediaError('p1.not_found');
      await tx.execute(sql`INSERT INTO media_assets(id, owner_account_id, purpose, pool_id, object_key, status)
        VALUES (${id}, ${owner}, ${input.purpose}, 'private', ${`rendered/${key}`}, 'ticket')`);
      await tx.execute(sql`INSERT INTO upload_tickets
        (id, owner_account_id, purpose, object_key, max_bytes, content_type, expires_at, status, video_school_id)
        VALUES (${id}, ${owner}, ${input.purpose}, ${upload}, ${input.bytes}, ${input.type},
          ${expiresAt.toISOString()}, 'open', ${video ? (school ?? null) : null})`);
    });
    return {
      id,
      url,
      expiresAt: expiresAt.toISOString(),
      headers: {
        'content-type': input.type,
        'content-length': String(input.bytes),
        'if-none-match': '*' as const,
      },
    };
  }

  storyVideoOptions(school?: string) {
    const policy = this.settings.video?.(school);
    if (!policy) throw new MediaError('p1.unavailable');
    const {
      enabled,
      maxBytes,
      maxSeconds,
      maxLongEdge,
      maxFps,
      maxBitrateKbps,
    } = policy;
    return {
      enabled,
      maxBytes,
      maxSeconds,
      maxLongEdge,
      maxFps,
      maxBitrateKbps,
    };
  }

  async complete(owner: string, id: string) {
    return this.db.transaction(async (tx) => {
      const [asset] = await tx.execute<Asset>(sql`SELECT * FROM media_assets
        WHERE id = ${id} AND owner_account_id = ${owner} FOR UPDATE`);
      if (!asset || asset.status === 'deleted')
        throw new MediaError('p1.not_found');
      if (asset.status !== 'ticket') return this.describe(asset, owner);
      const ticket = await this.readTicket(tx, id);
      if (!ticket || ticket.expired) throw new MediaError('p1.not_found');
      const actual = await this.stores.private.headObject(
        ticket.object_key,
        this.signal(),
      );
      if (
        !actual?.etag ||
        actual.size !== ticket.max_bytes ||
        actual.type !== ticket.content_type
      )
        throw new MediaError('p1.invalid_request');
      await tx.execute(
        sql`UPDATE upload_tickets SET status = 'used' WHERE id = ${id}`,
      );
      await tx.execute(
        sql`UPDATE media_assets SET status = 'queued', upload_etag = ${actual.etag} WHERE id = ${id}`,
      );
      await tx.execute(
        sql`INSERT INTO media_jobs(kind, asset_id) VALUES ('process', ${id})`,
      );
      return this.describe({ ...asset, status: 'queued' }, owner);
    });
  }

  async asset(owner: string, id: string) {
    const [asset] = await this.db
      .execute<Asset>(sql`SELECT * FROM media_assets WHERE id = ${id}
      AND status <> 'deleted' AND (expires_at IS NULL OR expires_at > statement_timestamp())
      AND purpose <> 'view_once'
      AND purpose <> 'timetable'
      AND (owner_account_id = ${owner} OR pool_id = 'public')`);
    if (!asset) throw new MediaError('p1.not_found');
    return this.describe(asset, owner);
  }

  async describe(
    asset: Asset,
    owner: string,
    evidence = false,
    campus = false,
    signedCap = Infinity,
  ) {
    const seconds = Math.min(
      this.settings.signedSeconds(),
      signedCap,
      asset.expires_at
        ? Math.floor((new Date(asset.expires_at).getTime() - Date.now()) / 1000)
        : Infinity,
    );
    const visible =
      asset.status === 'ready' &&
      seconds > 0 &&
      asset.purpose !== 'timetable' &&
      (asset.purpose !== 'view_once' || evidence || campus) &&
      (evidence ||
        (!asset.hidden &&
          (asset.scan_status === 'skipped' || asset.scan_status === 'done') &&
          asset.sensitivity === 'none' &&
          (campus ||
            asset.pool_id === 'public' ||
            asset.owner_account_id === owner)));
    const variants = visible
      ? await Promise.all(
          asset.variants.map(async (variant) => {
            const { width, height } = variant;
            const key = filename(asset.object_key, variant);
            const url =
              asset.pool_id === 'public'
                ? new URL(key, this.baseUrl).href
                : await this.stores.private.presignGet(key, seconds);
            return { url, width, height };
          }),
        )
      : [];
    return {
      id: asset.id,
      state: asset.status,
      scanStatus: asset.scan_status,
      blurhash: visible ? asset.blurhash : null,
      variants,
    };
  }

  signal() {
    return AbortSignal.timeout(this.settings.timeoutSeconds() * 1000);
  }

  readTicket(tx: DbSession, id: string) {
    return tx
      .execute<Ticket>(
        sql`SELECT *, expires_at <= now() AS expired FROM upload_tickets WHERE id = ${id}`,
      )
      .then(([ticket]) => ticket);
  }

  async lockOwner(tx: DbSession, owner: string) {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${owner}, 90014))`,
    );
  }

  async campusPhotos(target: string) {
    const assets = await this.db
      .execute<Asset>(sql`SELECT * FROM media_assets WHERE target_id = ${target}
      AND purpose = 'campus' AND published_at IS NOT NULL AND status = 'ready' AND NOT hidden ORDER BY id`);
    return Promise.all(
      assets.map((asset) => this.describe(asset, '', false, true)),
    );
  }

  async messageImage(target: string, id: string, viewOnceUntil?: string) {
    const [asset] = await this.db.execute<Asset>(sql`
      SELECT * FROM media_assets WHERE target_id = ${target} AND id = ${id}
        AND purpose = ${viewOnceUntil ? 'view_once' : 'message'} AND pool_id <> 'public'
    `);
    if (!asset) return { url: null };
    const cap = viewOnceUntil
      ? Math.min(
          this.settings.viewOnceSeconds?.() ?? 0,
          Math.floor((Date.parse(viewOnceUntil) - Date.now()) / 1000),
        )
      : Infinity;
    const { variants } = await this.describe(asset, '', false, true, cap);
    return { url: variants.at(-1)?.url ?? null };
  }

  async saveTimetable(
    owner: string,
    target: string,
    content: Buffer,
    extension: 'csv' | 'xlsx',
  ) {
    const variant = {
      suffix: 0,
      width: 0,
      height: 0,
      extension,
    };
    const root = `timetables/${target}`;
    return this.db.transaction(async (tx) => {
      await this.lockOwner(tx, owner);
      const [erased] = await tx.execute(
        sql`SELECT 1 FROM erased_media_owners WHERE owner_account_id = ${owner}`,
      );
      if (erased) throw new MediaError('p1.not_found');
      await this.stores.private.putObject(
        filename(root, variant),
        content,
        {
          contentType:
            extension === 'csv'
              ? 'text/csv; charset=utf-8'
              : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        },
        this.signal(),
      );
      await tx.execute(sql`INSERT INTO media_assets (id, owner_account_id, purpose, target_id, pool_id, object_key, status, variants, published_at)
        VALUES (${target}, ${owner}, 'timetable', ${target}, 'private', ${root}, 'ready',
          ${JSON.stringify([variant])}::jsonb, statement_timestamp()) ON CONFLICT (id) DO NOTHING`);
      return { accepted: true };
    });
  }
  async basemapTicket(school: string, owner: string, bytes: number) {
    if (bytes < pmtilesHeaderBytes) throw new MediaError('p1.invalid_request');
    const id = randomUUID();
    const seconds = this.settings.uploadSeconds();
    const expiresAt = new Date(Date.now() + seconds * 1000).toISOString();
    const url = await this.stores.public.presignPut(
      `uploads/basemap/${id}.pmtiles`,
      bytes,
      pmtilesMime,
      seconds,
    );
    await this.db.transaction(async (tx) => {
      await this.lockOwner(tx, owner);
      const [erased] = await tx.execute(
        sql`SELECT 1 FROM erased_media_owners WHERE owner_account_id = ${owner}`,
      );
      if (erased) throw new MediaError('p1.not_found');
      await tx.execute(
        sql`INSERT INTO basemap_uploads(id,school_id,owner_id,bytes,expires_at) VALUES (${id},${school},${owner},${bytes},${expiresAt})`,
      );
    });
    return { id, url, expiresAt, headers: { 'content-type': pmtilesMime } };
  }
  async completeBasemap(school: string, owner: string, id: string) {
    const staging = `uploads/basemap/${id}.pmtiles`;
    const tilesUrl = await this.db.transaction(async (tx) => {
      const [row] = await tx.execute<{
        bytes: string;
        expired: boolean;
        url: string | null;
      }>(sql`
        SELECT bytes, expires_at <= statement_timestamp() AS expired, published_url AS url
        FROM basemap_uploads WHERE id = ${id} AND school_id = ${school} AND owner_id = ${owner} FOR UPDATE`);
      if (!row || (!row.url && row.expired))
        throw new MediaError('p1.not_found');
      if (row.url) return row.url;
      const store = this.stores.public;
      const signal = this.signal();
      const head = await store.headObject(staging, signal);
      if (
        !head?.etag ||
        head.size !== Number(row.bytes) ||
        head.type !== pmtilesMime ||
        !store.getObjectPrefix
      )
        throw new MediaError('p1.invalid_request');
      const prefix = await store.getObjectPrefix(
        staging,
        pmtilesHeaderBytes,
        head.etag,
        signal,
      );
      if (!validPmtiles(prefix, head.size))
        throw new MediaError('p1.invalid_request');
      const final = `basemap/${school}/${id}/tiles.pmtiles`;
      await store.copyObject(
        this.buckets.public,
        staging,
        final,
        signal,
        head.etag,
      );
      const url = new URL(final, this.baseUrl).href;
      await tx.execute(
        sql`UPDATE basemap_uploads SET published_url = ${url} WHERE id = ${id}`,
      );
      return url;
    });
    // Phiếu PUT còn hạn có thể ghi lại staging, nên worker dọn sau khi phiếu hết hạn.
    return { tilesUrl };
  }

  async sweepBasemaps(tx: DbSession) {
    const rows = await tx.execute<{ id: string; published: boolean }>(sql`
      SELECT id, published_url IS NOT NULL AS published FROM basemap_uploads
      WHERE cleanup_pending AND expires_at <= statement_timestamp()
      ORDER BY expires_at LIMIT ${this.settings.sweepBatchSize()} FOR UPDATE SKIP LOCKED`);
    for (const row of rows) {
      await this.stores.public.deleteObject(
        `uploads/basemap/${row.id}.pmtiles`,
        this.signal(),
      );
      await tx.execute(
        row.published
          ? sql`UPDATE basemap_uploads SET cleanup_pending = false WHERE id = ${row.id}`
          : sql`DELETE FROM basemap_uploads WHERE id = ${row.id}`,
      );
    }
  }

  async timetableDownload(id: string, seconds: number) {
    const [asset] = await this.db
      .execute<Asset>(sql`SELECT * FROM media_assets WHERE id = ${id}
      AND purpose = 'timetable' AND pool_id = 'private' AND status = 'ready'`);
    const variant = asset?.variants[0];
    if (
      !asset ||
      (variant?.extension !== 'csv' && variant?.extension !== 'xlsx')
    )
      throw new MediaError('p1.not_found');
    return {
      url: await this.stores.private.presignGet(
        filename(asset.object_key, variant),
        seconds,
        `thoi-khoa-bieu.${variant.extension}`,
      ),
    };
  }

  async storyTypes(targets: string[]) {
    if (targets.length > (this.settings.storyTypeBatch?.() ?? 0))
      throw new MediaError('p1.invalid_request');
    const items = await this.db.execute(sql`
      SELECT target_id AS id, CASE WHEN bool_or(variants @> '[{"extension":"mp4"}]'::jsonb)
        THEN 'video' ELSE 'image' END AS "mediaType"
      FROM media_assets WHERE target_id = ANY(${sql.param(targets)}::uuid[])
        AND purpose = 'story' AND status = 'ready' AND expires_at > statement_timestamp()
      GROUP BY target_id
    `);
    return { items };
  }

  async storyAsset(target: string, id: string, posterId?: string) {
    const rows = await this.db.execute<Asset>(sql`
      SELECT * FROM media_assets WHERE target_id = ${target} AND id IN (${id}, ${posterId ?? id})
        AND purpose = 'story' AND pool_id <> 'public' AND expires_at > statement_timestamp()
    `);
    const read = async (assetId: string) => {
      const asset = rows.find((row) => row.id === assetId);
      if (!asset) return null;
      const { variants } = await this.describe(asset, '', false, true);
      return variants.at(-1)?.url ?? null;
    };
    const url = await read(id);
    return posterId
      ? { url, posterUrl: url ? await read(posterId) : null }
      : { url };
  }

  async reserve(
    owner: string,
    target: string,
    ids: string[],
    purpose: 'post' | 'campus' | 'message' | 'story' | 'view_once' = 'post',
    expiresAt?: string,
    posterId?: string,
  ) {
    if (!ids.length) return true;
    return this.db.transaction(async (tx) => {
      await this.lockOwner(tx, owner);
      const [erased] = await tx.execute(
        sql`SELECT 1 FROM erased_media_owners WHERE owner_account_id = ${owner}`,
      );
      if (erased) return false;
      const rows = await tx.execute<Asset>(sql`SELECT * FROM media_assets
        WHERE id IN (${sql.join(
          ids.map((id) => sql`${id}`),
          sql`, `,
        )})
        ORDER BY id FOR UPDATE`);
      if (
        rows.length !== ids.length ||
        rows.some(
          (asset) =>
            asset.owner_account_id !== owner ||
            asset.status !== 'ready' ||
            asset.purpose !== purpose ||
            (asset.target_id !== null && asset.target_id !== target),
        )
      )
        return false;
      if (purpose === 'story') {
        const video = rows.filter(({ variants }) =>
          variants.some(({ extension }) => extension === 'mp4'),
        );
        const poster = rows.find(({ id }) => id === posterId);
        if (
          video.length
            ? video.length !== 1 ||
              rows.length !== video.length + 1 ||
              !poster ||
              poster.id === video[0]!.id ||
              poster.hidden ||
              poster.sensitivity !== 'none' ||
              !['skipped', 'done'].includes(poster.scan_status)
            : posterId !== undefined
        )
          return false;
      }
      for (const { id } of rows)
        await tx.execute(
          sql`UPDATE media_assets SET target_id = ${target},
            expires_at = coalesce(expires_at, ${expiresAt ?? null}::timestamptz)
            WHERE id = ${id}`,
        );
      return true;
    });
  }

  async reserveProfile(input: {
    ownerId: string;
    avatarMediaId?: string | null | undefined;
    bannerMediaId?: string | null | undefined;
  }) {
    const requested = new Map<string, string>();
    if (input.avatarMediaId)
      requested.set(input.avatarMediaId.toLowerCase(), 'avatar');
    if (input.bannerMediaId) {
      const banner = input.bannerMediaId.toLowerCase();
      if (requested.has(banner)) return false;
      requested.set(banner, 'cover');
    }
    if (!requested.size) return true;
    const owner = input.ownerId.toLowerCase();
    return this.db.transaction(async (tx) => {
      await this.lockOwner(tx, owner);
      const [erased] = await tx.execute(sql`
        SELECT 1 FROM erased_media_owners WHERE owner_account_id = ${owner}
      `);
      if (erased) return false;
      const assets = await tx.execute<Asset>(sql`
        SELECT * FROM media_assets WHERE id = ANY(${sql.param([...requested.keys()])}::uuid[])
        ORDER BY id FOR UPDATE
      `);
      if (
        assets.length !== requested.size ||
        assets.some(
          (asset) =>
            asset.owner_account_id !== owner ||
            asset.purpose !== requested.get(asset.id) ||
            asset.status !== 'ready' ||
            asset.sensitivity !== 'none' ||
            asset.hidden ||
            !['done', 'skipped'].includes(asset.scan_status) ||
            (asset.target_id !== null && asset.target_id !== owner),
        )
      )
        return false;
      for (const asset of assets) {
        if (asset.pool_id === 'public') continue;
        const key = 'profiles/' + asset.id.replaceAll('-', '');
        await this.copy(asset, 'public', key);
        await tx.execute(sql`
          UPDATE media_assets SET target_id = ${owner}, pool_id = 'public',
            object_key = ${key}, published_at = now() WHERE id = ${asset.id}
        `);
        await this.queueRemove(tx, asset);
      }
      return true;
    });
  }

  async publish(
    eventId: string,
    target: string,
    scope: 'public' | 'private' | 'story' | 'ephemeral' | 'hidden',
    expiresAt: string | null,
    revision: number,
  ) {
    await this.db.transaction(async (tx) => {
      if (!(await recordInbox(tx, consumerName, eventId))) return;
      const assets = await this.forTarget(tx, target);
      for (const asset of assets) {
        if (asset.status !== 'ready' || asset.publication_revision >= revision)
          continue;
        const pool =
          scope === 'public' &&
          !expiresAt &&
          asset.scan_status === 'skipped' &&
          asset.sensitivity === 'none'
            ? 'public'
            : 'private';
        const prefix =
          scope === 'story'
            ? 'ephemeral/2d'
            : scope === 'ephemeral' || expiresAt
              ? 'ephemeral/10d'
              : 'published';
        const key = `${prefix}/${eventId.replaceAll('-', '')}/${asset.id.replaceAll('-', '')}`;
        if (pool === asset.pool_id && key === asset.object_key) continue;
        await this.copy(asset, pool, key);
        await tx.execute(sql`UPDATE media_assets SET pool_id = ${pool}, object_key = ${key},
          expires_at = coalesce(expires_at, ${expiresAt}::timestamptz), published_at = now(), hidden = ${scope === 'hidden'},
          publication_revision = ${revision} WHERE id = ${asset.id}`);
        await this.queueRemove(tx, asset);
      }
    });
  }

  forTarget(tx: DbSession, id: string) {
    return tx.execute<Asset>(
      sql`SELECT * FROM media_assets WHERE target_id = ${id} ORDER BY id FOR UPDATE`,
    );
  }

  async copy(from: Location, pool: 'private' | 'public', key: string) {
    const signal = this.signal();
    for (const variant of from.variants)
      await this.stores[pool].copyObject(
        this.buckets[from.pool_id],
        filename(from.object_key, variant),
        filename(key, variant),
        signal,
      );
  }

  async hold(caseId: string, targetId: string, eventId?: string) {
    await this.db.transaction(async (tx) => {
      if (eventId && !(await recordInbox(tx, consumerName, eventId))) return;
      await this.lockCase(tx, caseId);
      const [closed] = await tx.execute(
        sql`SELECT 1 FROM media_closed_cases WHERE case_id = ${caseId}`,
      );
      if (closed) return;
      for (const asset of await this.forTarget(tx, targetId)) {
        if (asset.status !== 'ready') continue;
        const key = `evidence/${caseId}/${asset.id}`;
        const [inserted] =
          await tx.execute(sql`INSERT INTO media_evidence VALUES
          (${caseId}, ${asset.id}, ${key}, ${JSON.stringify(asset.variants)}::jsonb)
          ON CONFLICT DO NOTHING RETURNING asset_id`);
        if (inserted) await this.copy(asset, 'private', key);
      }
    });
    return true;
  }

  async evidence(caseId: string) {
    const rows = await this.db
      .execute<Asset>(sql`SELECT a.*, e.object_key, e.variants, 'private' AS pool_id,
      'ready' AS status, NULL AS expires_at FROM media_evidence e
      JOIN media_assets a ON a.id = e.asset_id WHERE e.case_id = ${caseId}
      AND NOT EXISTS (SELECT 1 FROM media_closed_cases c WHERE c.case_id = e.case_id)`);
    return Promise.all(rows.map((row) => this.describe(row, '', true)));
  }

  async lockCase(tx: DbSession, caseId: string) {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${caseId}, 14009))`,
    );
  }

  async close(
    eventId: string,
    caseId: string,
    keep: boolean,
    closedAt: string,
  ) {
    await this.db.transaction(async (tx) => {
      if (!(await recordInbox(tx, consumerName, eventId))) return;
      await this.lockCase(tx, caseId);
      await tx.execute(
        sql`INSERT INTO media_closed_cases VALUES (${caseId}) ON CONFLICT DO NOTHING`,
      );
      const rows = await tx.execute<
        Location & { asset_id: string }
      >(sql`DELETE FROM media_evidence
        WHERE case_id = ${caseId} RETURNING asset_id, object_key, variants, 'private' AS pool_id`);
      for (const location of rows) {
        const days = keep ? this.settings.moderatedDays() : 0;
        await tx.execute(sql`INSERT INTO media_jobs(kind, asset_id, payload, available_at)
          VALUES ('evidence-remove', ${location.asset_id}, ${JSON.stringify(location)}::jsonb,
            ${closedAt}::timestamptz + make_interval(days => ${days}))`);
      }
    });
  }

  async queueRemove(
    tx: DbSession,
    asset: Asset,
    upload?: string,
    notBefore?: Date,
  ) {
    const { id, object_key, pool_id, variants } = asset;
    await tx.execute(sql`INSERT INTO media_jobs(kind, asset_id, payload, available_at) VALUES
      ('remove', ${id}, ${JSON.stringify({ object_key, pool_id, variants, upload })}::jsonb,
        coalesce(${notBefore ? new Date(notBefore).toISOString() : null}::timestamptz, now()))`);
  }

  async remove(tx: DbSession, asset: Asset) {
    if (asset.status === 'deleted') return;
    const ticket = await this.readTicket(tx, asset.id);
    const cleanup =
      asset.status === 'queued'
        ? {
            ...asset,
            variants: mediaVariantWidths.map((suffix) => ({
              suffix,
              width: 0,
              height: 0,
            })),
          }
        : asset;
    await this.queueRemove(tx, cleanup, ticket?.object_key);
    await tx.execute(sql`DELETE FROM upload_tickets WHERE id = ${asset.id}`);
    await tx.execute(sql`UPDATE media_assets SET status = 'deleted', target_id = NULL,
      variants = '[]', blurhash = NULL, upload_etag = NULL,
      content_hash = NULL, phash = NULL WHERE id = ${asset.id}`);
  }

  async removeTarget(eventId: string, target: string) {
    await this.db.transaction(async (tx) => {
      if (!(await recordInbox(tx, consumerName, eventId))) return;
      for (const asset of await this.forTarget(tx, target))
        await this.remove(tx, asset);
    });
  }

  async erase(eventId: string, owner: string) {
    await this.db.transaction(async (tx) => {
      if (!(await recordInbox(tx, consumerName, eventId))) return;
      await this.lockOwner(tx, owner);
      await tx.execute(
        sql`UPDATE basemap_uploads SET owner_id = NULL WHERE owner_id = ${owner}`,
      );
      await tx.execute(
        sql`INSERT INTO erased_media_owners VALUES (${owner}) ON CONFLICT DO NOTHING`,
      );
      const assets = await tx.execute<Asset>(sql`SELECT * FROM media_assets
        WHERE owner_account_id = ${owner} ORDER BY id FOR UPDATE`);
      for (const asset of assets) {
        await this.remove(tx, asset);
        await tx.execute(
          sql`UPDATE media_assets SET owner_account_id = NULL WHERE id = ${asset.id}`,
        );
        await tx.execute(
          sql`INSERT INTO media_erasure_assets VALUES (${owner}, ${asset.id}) ON CONFLICT DO NOTHING`,
        );
      }
      await tx.execute(
        sql`INSERT INTO media_erasures VALUES (${owner}) ON CONFLICT DO NOTHING`,
      );
    });
  }

  async confirmErasures(tx: DbSession) {
    const owners = await tx.execute<{
      owner: string;
    }>(sql`DELETE FROM media_erasures e
      WHERE NOT EXISTS (SELECT 1 FROM media_erasure_assets a JOIN media_jobs j ON j.asset_id = a.asset_id
        WHERE a.owner = e.owner AND j.kind <> 'evidence-remove') RETURNING owner`);
    for (const { owner } of owners) {
      await tx.execute(
        sql`DELETE FROM media_erasure_assets WHERE owner = ${owner}`,
      );
      await enqueue(tx, {
        subject: erasureCompletionSubjects.media,
        envelope: {
          event_id: randomUUID(),
          entity_id: owner,
          version: 1,
          payload: { userId: owner },
        },
        trace: {},
      });
    }
  }
}
