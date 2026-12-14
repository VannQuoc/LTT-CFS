import { createHmac, randomUUID } from 'node:crypto';
import {
  emailPaths,
  notificationEmailDelivery,
  settingsRegistry,
} from '@ltt/contracts';
import type { notificationEmailResult } from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import { z } from 'zod';
import { issueUnsubscribe } from './email-signatures.js';
import type { createResendSender } from './credential-mail-resend.js';
import { escapeHtml } from './credential-mail-resend.js';

type Delivery = z.infer<typeof notificationEmailDelivery>;
type Result = z.infer<typeof notificationEmailResult>['status'];
type Copy = { subject: string; body: string; sender?: string | null };
type Policy = {
  cap: number;
  reserve: number;
  hourly: number;
  ttlDays: number;
  bypassSuppression?: boolean;
  copy: Copy;
  sender?: string | null;
  windowSeconds?: number;
  webhookMaxRecipients?: number;
};
const webhookEvent = z.object({
  type: z.string(),
  data: z.object({ to: z.array(z.email()).min(1) }).optional(),
});

export class EmailDelivery {
  private readonly db: ServiceDatabase;
  private readonly key: string;
  private readonly policy: () => Policy;

  constructor(db: ServiceDatabase, key: string, policy: () => Policy) {
    this.db = db;
    this.key = key;
    this.policy = policy;
  }

  private hash(address: string) {
    return createHmac('sha256', this.key)
      .update('email-suppression:' + address.trim().toLowerCase())
      .digest('hex');
  }

  async suppressed(address: string, tx: DbSession = this.db) {
    const [row] = await tx.execute(sql`
      SELECT 1 FROM email_suppressions WHERE email_hash = ${this.hash(address)}
    `);
    return Boolean(row);
  }

  async recordWebhook(raw: Buffer, id: string, expiresAt: number) {
    let payload: unknown;
    try {
      payload = JSON.parse(raw.toString('utf8'));
    } catch {
      return false;
    }
    const parsed = webhookEvent.safeParse(payload);
    if (!parsed.success) return false;
    const { type, data } = parsed.data;
    const reason =
      type === 'email.bounced'
        ? 'bounce'
        : type === 'email.complained'
          ? 'complaint'
          : undefined;
    if (!reason) return true;
    if (
      !data ||
      data.to.length >
        (this.policy().webhookMaxRecipients ??
          settingsRegistry['email.webhook.maxRecipients'].default)
    )
      return false;
    await this.db.transaction(async (tx) => {
      const [first] = await tx.execute(sql`
        INSERT INTO email_webhook_receipts VALUES (${id}, to_timestamp(${expiresAt}))
        ON CONFLICT DO NOTHING RETURNING event_id
      `);
      if (!first) return;
      for (const hash of [
        ...new Set(data.to.map((email) => this.hash(email))),
      ].sort()) {
        await tx.execute(sql`
          INSERT INTO email_suppressions (email_hash, reason) VALUES (${hash}, ${reason})
          ON CONFLICT (email_hash) DO UPDATE SET reason = excluded.reason
          WHERE excluded.reason = 'complaint'
        `);
      }
    });
    return true;
  }

  private lockQuota(tx: DbSession) {
    return tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended('email-quota', 0))`,
    );
  }

  private async counts(tx: DbSession, recipient: string | null) {
    const window =
      this.policy().windowSeconds ??
      settingsRegistry['email.notification.rateWindowSeconds'].default;
    const [row] = await tx.execute<{ daily: number; hourly: number }>(sql`
      SELECT count(*) FILTER (
        WHERE created_at >= date_trunc('day', statement_timestamp(), 'UTC')
      )::int AS daily, count(*) FILTER (
        WHERE recipient_id = ${recipient} AND created_at >= statement_timestamp() - make_interval(secs => ${window})
      )::int AS hourly
      FROM email_log WHERE created_at >= least(
        date_trunc('day', statement_timestamp(), 'UTC'),
        statement_timestamp() - make_interval(secs => ${window})
      )
    `);
    return row!;
  }

  async allowCredential(email: string, security: boolean) {
    return this.db.transaction(async (tx) => {
      await this.lockQuota(tx);
      const { cap, reserve, bypassSuppression } = this.policy();
      if (
        !(security && bypassSuppression) &&
        (await this.suppressed(email, tx))
      )
        return false;
      const { daily } = await this.counts(tx, null);
      if (daily >= (security ? cap : Math.max(0, cap - reserve))) return false;
      await tx.execute(
        sql`INSERT INTO email_log (reservation_id) VALUES (${randomUUID()})`,
      );
      return true;
    });
  }

  async deliver(
    input: Delivery,
    options: {
      origin: string;
      maySend(email: string): boolean;
      send: ReturnType<typeof createResendSender>;
    },
  ): Promise<Result> {
    const { id, recipient, type } = input;
    const reservation = await this.db.transaction(async (tx) => {
      await this.lockQuota(tx);
      const [user] = await tx.execute<{ email: string }>(sql`
        SELECT email FROM users WHERE id = ${recipient}
          AND status = 'active' AND email_verified_at IS NOT NULL
      `);
      if (
        !user ||
        !options.maySend(user.email) ||
        (await this.suppressed(user.email, tx))
      )
        return { status: 'skipped' } as const;
      const addressHash = this.hash(user.email);
      const [prior] = await tx.execute<{
        recipient_id: string;
        email_hash: string;
        unsubscribe_expires: string;
        delivered: boolean;
        notification_type: string;
        notification_copy: Copy | null;
      }>(sql`SELECT recipient_id, email_hash, unsubscribe_expires, delivered, notification_type, notification_copy
        FROM email_log WHERE reservation_id = ${id}`);
      if (prior) {
        if (
          prior.recipient_id !== recipient ||
          prior.email_hash !== addressHash ||
          prior.notification_type !== type
        )
          return { status: 'skipped' } as const;
        if (prior.delivered) return { status: 'sent' } as const;
        return {
          email: user.email,
          expires: Number(prior.unsubscribe_expires),
          copy: prior.notification_copy ?? {
            ...settingsRegistry['email.notification.copy'].default,
            sender: null,
          },
        };
      }
      const {
        cap,
        reserve,
        hourly,
        ttlDays,
        copy: draft,
        sender,
      } = this.policy();
      const copy = { ...draft, sender };
      const counts = await this.counts(tx, recipient);
      if (counts.daily >= Math.max(0, cap - reserve) || counts.hourly >= hourly)
        return { status: 'limited' } as const;
      const expires = Math.floor(Date.now() / 1000) + ttlDays * 86400;
      await tx.execute(sql`INSERT INTO email_log
        (reservation_id, recipient_id, email_hash, unsubscribe_expires, notification_type, notification_copy)
        VALUES (${id}, ${recipient}, ${addressHash}, ${expires}, ${type}, ${JSON.stringify(copy)}::jsonb)`);
      return { email: user.email, expires, copy };
    });
    if ('status' in reservation) return reservation.status;
    const link = new URL('/feed', options.origin).href;
    const unsubscribe = new URL(emailPaths.unsubscribe, options.origin);
    unsubscribe.searchParams.set(
      'token',
      issueUnsubscribe({ recipient, type }, reservation.expires, this.key),
    );
    const { body: text, subject } = reservation.copy;
    await options.send(
      {
        to: [reservation.email],
        subject,
        text: `${text}\n${link}\n\nHủy nhận loại thông báo này: ${unsubscribe.href}`,
        html: `<p>${escapeHtml(text)}</p><p><a href="${link}">Mở LTT Confession</a></p><p><a href="${unsubscribe.href}">Hủy nhận loại thông báo này</a></p>`,
        headers: {
          'List-Unsubscribe': `<${unsubscribe.href}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      },
      createHmac('sha256', this.key)
        .update('notification-email:' + id)
        .digest('hex'),
      reservation.copy.sender,
    );
    await this.db.execute(
      sql`UPDATE email_log SET delivered = true WHERE reservation_id = ${id}`,
    );
    return 'sent';
  }

  async purge(batch: number, logDays: number) {
    await this.db
      .execute(sql`DELETE FROM email_webhook_receipts WHERE event_id IN (
      SELECT event_id FROM email_webhook_receipts WHERE expires_at < now()
      ORDER BY expires_at LIMIT ${batch}
    )`);
    await this.db.execute(sql`DELETE FROM email_log WHERE reservation_id IN (
      SELECT reservation_id FROM email_log WHERE created_at < now() - make_interval(days => ${logDays})
      ORDER BY created_at LIMIT ${batch}
    )`);
  }
}
