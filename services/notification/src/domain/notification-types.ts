export type Notice = {
  recipientId: string;
  objectId: string;
  outcome: 'no_violation' | 'violation' | null;
  occurredAt: string;
};

export type ResolveReports = (
  caseId: string,
  closedAt: string,
) => Promise<{
  reports: { recipientId: string; reportId: string }[];
}>;

export interface NotificationType {
  readonly subject: string;
  readonly type: 'case_outcome' | 'message';
  readonly template: string;
  readonly channels: readonly ('in_app' | 'push')[];
  readonly pushPreference: string;
  resolve(
    event: unknown,
    loadReports: ResolveReports,
  ): Promise<{ eventId: string; notices: Notice[] }>;
}

export class NotificationTypeRegistry<
  T extends Pick<NotificationType, 'subject'> & { type: string } =
    NotificationType,
> {
  readonly #types = new Map<string, T>();
  constructor(types: readonly T[]) {
    for (const type of types) this.#types.set(type.subject, type);
  }
  byType(type: string) {
    return [...this.#types.values()].find(
      (definition) => definition.type === type,
    );
  }
  get(subject: string) {
    return this.#types.get(subject);
  }
}
