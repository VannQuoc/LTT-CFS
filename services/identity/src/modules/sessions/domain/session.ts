export type SessionPolicy = {
  maxDevices: number;
  ttlDays: number;
  accessTtlSeconds: number;
};

export type SessionGrant = {
  sessionId: string;
  userId: string;
  now: Date;
  expiresAt: Date;
};
