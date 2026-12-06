import type { ModerationPriority, ModerationReason } from './report.js';

export function prioritizeReport(
  reason: ModerationReason,
  reporterCount: number,
  reach: number,
  thresholds: { reports: number; reach: number },
): ModerationPriority {
  if (reason === 'self_harm' || reason === 'immediate_danger') return 'urgent';
  if (
    reason === 'nudity' ||
    reason === 'threat' ||
    reason === 'personal_information' ||
    reporterCount >= thresholds.reports ||
    reach >= thresholds.reach
  )
    return 'high';
  return 'normal';
}
