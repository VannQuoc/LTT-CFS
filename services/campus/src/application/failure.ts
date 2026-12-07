type FailureCode =
  | 'p1.invalid_request'
  | 'p1.invalid_session'
  | 'p1.not_found'
  | 'p1.forbidden'
  | 'p1.conflict'
  | 'p1.reauth_required'
  | 'p1.unavailable';

export class CampusFailure extends Error {
  readonly code: FailureCode;
  constructor(code: FailureCode) {
    super(code);
    this.code = code;
  }
}

export function requireCampus(
  value: unknown,
  code: FailureCode,
): asserts value {
  if (!value) throw new CampusFailure(code);
}
