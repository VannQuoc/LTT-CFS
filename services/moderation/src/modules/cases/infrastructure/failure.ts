import type { P1ProblemCode } from '@ltt/contracts';

export class ModerationFailure extends Error {
  readonly code: P1ProblemCode;

  constructor(code: P1ProblemCode) {
    super(code);
    this.code = code;
  }
}

export function requireCase(
  condition: unknown,
  code: P1ProblemCode,
): asserts condition {
  if (!condition) throw new ModerationFailure(code);
}
