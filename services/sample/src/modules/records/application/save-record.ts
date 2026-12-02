import { nextRecord } from '../domain/record.js';
import type { RecordState } from '../domain/record.js';

export interface RecordWriter {
  save(
    id: string,
    decide: (previous?: RecordState) => RecordState,
    requestId: string,
  ): Promise<RecordState>;
}

export class SaveRecord {
  readonly #records: RecordWriter;

  constructor(records: RecordWriter) {
    this.#records = records;
  }

  execute(id: string, label: string, requestId: string) {
    return this.#records.save(
      id,
      (previous) => nextRecord(id, label, previous),
      requestId,
    );
  }
}
