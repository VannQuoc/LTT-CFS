import type { ModerationReport } from '../domain/report.js';

export type EvidenceHold =
  | { available: false; groupId?: string | null; schoolId?: string | null }
  | {
      available: true;
      groupId: string | null;
      schoolId: string | null;
      reach: number;
    };

export interface ReportLimits {
  count: number;
  windowMinutes: number;
  highPriorityReports: number;
  highPriorityReach: number;
}

export interface ReportStore {
  submit(
    reporterId: string,
    report: ModerationReport,
    limits: ReportLimits,
    hold: (caseId: string, version: number) => Promise<EvidenceHold>,
  ): Promise<{ id: string } | 'rate_limited' | 'erased'>;
}
