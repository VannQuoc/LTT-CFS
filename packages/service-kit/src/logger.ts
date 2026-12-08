import pino from 'pino';
import type { DestinationStream, Level } from 'pino';

const events = [
  'service.started',
  'service.stopped',
  'service.requestFailed',
  'service.backgroundFailed',
  'database.connectionLost',
  'settings.invalid',
  'settings.stale',
  'settings.unavailable',
  'erasure.completionIgnored',
  'erasure.ledgerDisabled',
  'erasure.ledgerWriteFailed',
  'identity.mail.deliveryFailed',
  'identity.mail.preview.email_otp',
  'identity.mail.preview.password_reset',
  'identity.mail.preview.password_changed',
  'identity.mail.preview.session_reuse',
  'identity.mail.preview.export_ready',
] as const;
export type LogEvent = (typeof events)[number];
type TraceContext = { request_id?: string; trace_id?: string };

export function createLogger(
  level: Level | 'silent',
  destination?: DestinationStream,
) {
  const logger = pino({ level, base: null }, destination);
  return {
    log(level: Level, event: LogEvent, context?: TraceContext) {
      if (!events.includes(event)) return;
      // Accept only the application's trace formats. Never forward arbitrary fields or errors.
      const fields: TraceContext = {};
      if (
        typeof context?.request_id === 'string' &&
        /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(
          context.request_id,
        )
      )
        fields.request_id = context.request_id;
      if (
        typeof context?.trace_id === 'string' &&
        /^[0-9a-f]{32}$/i.test(context.trace_id)
      )
        fields.trace_id = context.trace_id;
      logger[level](fields, event);
    },
  };
}
