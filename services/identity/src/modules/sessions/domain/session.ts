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
export type SessionActor = Pick<SessionGrant, 'userId' | 'sessionId'>;

export type SessionDevice = {
  sessionId: string;
  device: string;
  createdAt: string;
  expiresAt: string;
  current: boolean;
};
