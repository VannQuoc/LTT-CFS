import { setTimeout as delay } from 'node:timers/promises';
import { sql } from '@ltt/db-kit';
import type { DbSession } from '@ltt/db-kit';
import { processImage, RejectedImage } from './images.js';
import { validateMp4 } from './video.js';
import { filename } from './pg-media.js';
import type { Asset, Job, PgMedia } from './pg-media.js';

async function processUpload(media: PgMedia, tx: DbSession, asset: Asset) {
  if (asset.status !== 'queued') return;
  const ticket = await media.readTicket(tx, asset.id);
  if (!ticket || !asset.upload_etag) throw new Error('Thiếu phiếu tải lên.');
  const deadline = Date.now() + media.settings.timeoutSeconds() * 1000;
  const signal = media.signal();
  const storage = media.stores.private;
  const clearUpload = async () => {
    const uploadOnly = { ...asset, variants: [] };
    await media.queueRemove(tx, uploadOnly, ticket.object_key);
    if (!ticket.expired)
      await media.queueRemove(
        tx,
        uploadOnly,
        ticket.object_key,
        ticket.expires_at,
      );
  };
  let result;
  try {
    const info = await storage.headObject(ticket.object_key, signal);
    if (
      info?.etag !== asset.upload_etag ||
      info.size !== ticket.max_bytes ||
      info.type !== ticket.content_type
    )
      throw new RejectedImage('Object đã thay đổi sau khi hoàn tất phiếu.');
    if (ticket.content_type === 'video/mp4') {
      const limits = media.settings.video?.(
        ticket.video_school_id ?? undefined,
      );
      if (
        asset.purpose !== 'story' ||
        !limits?.enabled ||
        ticket.max_bytes > limits.maxBytes ||
        media.settings.scannerEnabled()
      )
        throw new RejectedImage('Video hiện không được tiếp nhận.');
      const budget = AbortSignal.timeout(limits.timeoutMs);
      const videoSignal = AbortSignal.any([signal, budget]);
      const video = await validateMp4(
        storage.readStream(ticket.object_key, videoSignal, asset.upload_etag),
        ticket.max_bytes,
        limits,
        videoSignal,
      ).catch((error: unknown) => {
        if (budget.aborted) throw new RejectedImage('Kiểm tra MP4 quá hạn.');
        throw error;
      });
      const { hash } = video;
      const [blocked] = await tx.execute(
        sql`SELECT 1 FROM media_blocklist WHERE content_hash = ${hash}`,
      );
      if (blocked) throw new RejectedImage('Video thuộc danh sách chặn.');
      const variant = {
        suffix: video.width,
        width: video.width,
        height: video.height,
        extension: 'mp4' as const,
      };
      await storage.copyObject(
        media.buckets.private,
        ticket.object_key,
        filename(asset.object_key, variant),
        media.signal(),
        asset.upload_etag,
      );
      await tx.execute(sql`UPDATE media_assets SET status = 'ready', content_hash = ${hash},
        variants = ${JSON.stringify([variant])}::jsonb, scan_status = 'skipped' WHERE id = ${asset.id}`);
      await clearUpload();
      return;
    }
    const body = await storage.getObject(
      ticket.object_key,
      asset.upload_etag,
      signal,
    );
    if (body.byteLength !== ticket.max_bytes)
      throw new RejectedImage('Dung lượng không khớp.');
    result = await processImage(
      body,
      ticket.content_type,
      {
        edge: media.settings.edge(),
        pixels: media.settings.pixels(),
        blurhash: media.settings.blurhash(),
        webp: media.settings.webp(),
        native: media.settings.native(),
      },
      deadline,
    );
    const [blocked] = await tx.execute(sql`SELECT 1 FROM media_blocklist
      WHERE content_hash = ${result.hash} OR phash = ${result.phash}`);
    if (blocked) throw new RejectedImage('Ảnh thuộc danh sách chặn.');
  } catch (error) {
    if (
      !(error instanceof RejectedImage) &&
      !(
        error instanceof Error &&
        ['PreconditionFailed', 'NoSuchKey'].includes(error.name)
      )
    )
      throw error;
    await tx.execute(
      sql`UPDATE media_assets SET status = 'rejected' WHERE id = ${asset.id}`,
    );
    await clearUpload();
    return;
  }
  const variants = [];
  for (const { width, data, info } of result.variants) {
    await storage.putObject(
      `${asset.object_key}/${width}.webp`,
      data,
      { contentType: 'image/webp' },
      signal,
    );
    variants.push({ suffix: width, width: info.width, height: info.height });
  }
  await tx.execute(sql`UPDATE media_assets SET status = 'ready',
    content_hash = ${result.hash}, phash = ${result.phash}, blurhash = ${result.blurhash},
    variants = ${JSON.stringify(variants)}::jsonb,
    scan_status = ${media.settings.scannerEnabled() ? 'failed' : 'skipped'} WHERE id = ${asset.id}`);
  await clearUpload();
}

async function removeObjects(media: PgMedia, job: Job) {
  const { object_key, pool_id, variants, upload } = job.payload;
  const signal = media.signal();
  if (upload) await media.stores.private.deleteObject(upload, signal);
  const keys = variants.map((variant) => filename(object_key, variant));
  for (const key of keys) await media.stores[pool_id].deleteObject(key, signal);
  if (pool_id === 'public' && keys.length)
    await media.cdn.purge(
      keys.map((key) => new URL(key, media.baseUrl).href),
      signal,
    );
}

export async function runMediaJob(media: PgMedia, failed: () => void) {
  return media.db.transaction(async (tx) => {
    const [lock] = await tx.execute<{ acquired: boolean }>(sql`SELECT
      pg_try_advisory_xact_lock(90014, 1) AS acquired`);
    if (!lock?.acquired) return false;
    const [job] =
      await tx.execute<Job>(sql`SELECT * FROM media_jobs WHERE available_at <= now()
      ORDER BY (kind = 'process'), available_at, id LIMIT 1 FOR UPDATE SKIP LOCKED`);
    if (!job) {
      await media.confirmErasures(tx);
      return false;
    }
    try {
      // Savepoint giữ thay đổi SQL nhất quán khi một lệnh R2 thất bại giữa chừng.
      await tx.execute(sql`SAVEPOINT media_job`);
      if (job.kind === 'process') {
        const [asset] = await tx.execute<Asset>(
          sql`SELECT * FROM media_assets WHERE id = ${job.asset_id} FOR UPDATE`,
        );
        if (asset) await processUpload(media, tx, asset);
      } else {
        await removeObjects(media, job);
      }
      await tx.execute(sql`DELETE FROM media_jobs WHERE id = ${job.id}`);
      await media.confirmErasures(tx);
      await tx.execute(sql`UPDATE media_assets a SET owner_account_id = NULL
        WHERE a.id = ${job.asset_id} AND a.status = 'deleted'
        AND NOT EXISTS (SELECT 1 FROM media_jobs j WHERE j.asset_id = a.id AND j.kind <> 'evidence-remove')`);
      await tx.execute(sql`DELETE FROM media_assets a WHERE a.id = ${job.asset_id} AND a.status = 'deleted'
        AND NOT EXISTS (SELECT 1 FROM media_evidence e WHERE e.asset_id = a.id)
        AND NOT EXISTS (SELECT 1 FROM media_jobs j WHERE j.asset_id = a.id)
        AND NOT EXISTS (SELECT 1 FROM media_erasure_assets e WHERE e.asset_id = a.id)`);
      await tx.execute(sql`RELEASE SAVEPOINT media_job`);
    } catch {
      failed();
      await tx.execute(sql`ROLLBACK TO SAVEPOINT media_job`);
      await tx.execute(sql`UPDATE media_jobs SET attempts = attempts + 1,
        available_at = now() + ${media.settings.retryMs()} * interval '1 millisecond' WHERE id = ${job.id}`);
    }
    return true;
  });
}

async function sweep(media: PgMedia) {
  await media.db.transaction(async (tx) => {
    const rows =
      await tx.execute<Asset>(sql`SELECT * FROM media_assets WHERE status IN ('ticket','queued','ready','rejected')
      AND ((published_at IS NULL AND created_at <= now() - make_interval(hours => ${media.settings.orphanHours()}))
      OR (expires_at IS NOT NULL AND expires_at <= now() - make_interval(mins => ${media.settings.expiredGraceMinutes()})))
      ORDER BY id LIMIT ${media.settings.sweepBatchSize()} FOR UPDATE SKIP LOCKED`);
    for (const asset of rows) await media.remove(tx, asset);
    await media.sweepBasemaps(tx);
  });
}

export async function runMediaWorker(
  media: PgMedia,
  signal: AbortSignal,
  failed: () => void,
  pollMs: () => number,
  sweepMs: () => number,
) {
  let nextSweep = 0;
  while (!signal.aborted) {
    if (Date.now() >= nextSweep) {
      await sweep(media).catch(failed);
      nextSweep = Date.now() + sweepMs();
    }
    if (
      await runMediaJob(media, failed).catch(() => {
        failed();
        return false;
      })
    )
      continue;
    try {
      await delay(pollMs(), undefined, { signal });
    } catch (error) {
      if (!signal.aborted) throw error;
    }
  }
}
