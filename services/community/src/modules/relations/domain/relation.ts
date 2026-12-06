export class RelationFailure extends Error {
  readonly code: 'p1.not_found' | 'p1.invalid_request' | 'p1.conflict';

  constructor(code: RelationFailure['code']) {
    super(code);
    this.code = code;
  }
}
