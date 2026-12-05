type GroupProblem =
  'p1.conflict' | 'p1.forbidden' | 'p1.invalid_request' | 'p1.not_found';

export class GroupFailure extends Error {
  readonly code: GroupProblem;

  constructor(code: GroupProblem) {
    super(code);
    this.code = code;
  }
}
