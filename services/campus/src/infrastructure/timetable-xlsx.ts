import { Worker } from 'node:worker_threads';
import type { SettingValue } from '@ltt/contracts';
import { CampusFailure, requireCampus } from '../application/failure.js';

type Budget = SettingValue<'campus.timetable.xlsxBudget'>;
type Cell = string | number | boolean | Date | null;
type Row = Cell[];
const minuteCount = 24 * 60;
const twoDigits = (value: number) => String(value).padStart(2, '0');

function cellText(cell: Cell, isTime: boolean) {
  if (typeof cell === 'string') return cell.trim();
  if (cell === null) return '';
  if (
    isTime &&
    cell instanceof Date &&
    !cell.getUTCSeconds() &&
    !cell.getUTCMilliseconds()
  )
    return `${twoDigits(cell.getUTCHours())}:${twoDigits(cell.getUTCMinutes())}`;
  if (isTime && typeof cell === 'number' && cell >= 0 && cell < 1) {
    const minutes = Math.round(cell * minuteCount);
    if (Math.abs(cell * minuteCount - minutes) <= Number.EPSILON * minuteCount)
      return `${twoDigits(Math.floor(minutes / 60))}:${twoDigits(minutes % 60)}`;
  }
  requireCampus(typeof cell === 'number' && !isTime, 'p1.invalid_request');
  return String(cell);
}

export function createTimetableXlsxReader() {
  let running = 0;
  return async (
    xlsx: string,
    byteLimit: number,
    rowLimit: number,
    fieldLength: number,
    template: SettingValue<'campus.timetable.template'>,
    budget: Budget,
  ) => {
    requireCampus(
      Buffer.byteLength(xlsx, 'base64') <= byteLimit,
      'p1.invalid_request',
    );
    requireCampus(running < budget.workers, 'p1.unavailable');
    const bytes = Buffer.from(xlsx, 'base64');
    const source = import.meta.url.endsWith('.ts')
      ? './timetable-xlsx-worker.ts'
      : './timetable-xlsx-worker.js';
    running++;
    try {
      const worker = new Worker(new URL(source, import.meta.url), {
        workerData: {
          xlsx: bytes,
          maxExpanded: budget.expandedMiB * 1024 * 1024,
          maxEntries: budget.entries,
          maxRows: rowLimit,
          maxColumns: Object.keys(template).length,
          maxCellLength: Math.max(
            fieldLength,
            ...Object.values(template).map((heading) => heading.length),
          ),
        },
        resourceLimits: { maxOldGenerationSizeMb: budget.heapMiB },
      });
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const rows = await new Promise<Row[] | null>((resolve) => {
          timer = setTimeout(() => resolve(null), budget.timeoutMs);
          worker.once('message', resolve);
          worker.once('error', () => resolve(null));
          worker.once('exit', () => resolve(null));
        });
        requireCampus(rows, 'p1.invalid_request');
        const header = rows[0]?.map((cell) => cellText(cell, false)) ?? [];
        const times = new Set([
          header.indexOf(template.start),
          header.indexOf(template.end),
        ]);
        return [
          header,
          ...rows
            .slice(1)
            .map((row) =>
              row.map((cell, index) => cellText(cell, times.has(index))),
            )
            .filter((row) => row.some(Boolean)),
        ];
      } finally {
        clearTimeout(timer);
        await worker.terminate();
      }
    } catch (error) {
      if (error instanceof CampusFailure) throw error;
      throw new CampusFailure('p1.unavailable');
    } finally {
      running--;
    }
  };
}
