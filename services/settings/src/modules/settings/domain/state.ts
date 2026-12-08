export type Value =
  string | number | boolean | null | Value[] | { [key: string]: Value };
export type Override = { value: Value; locked: boolean } | { deleted: true };
export type VersionedOverride = { version: number; override: Override };

export class SettingsFailure extends Error {
  readonly status: 400 | 403 | 404 | 409 | 412 | 428;
  readonly code: string;

  constructor(status: SettingsFailure['status'], code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export class SettingsVersionConflict extends SettingsFailure {
  readonly current:
    | { version: number; override: Override; key: string }
    | { version: number; values: Record<string, Value> };
  constructor(current: SettingsVersionConflict['current']) {
    super(412, 'version_mismatch');
    this.current = current;
  }
}
