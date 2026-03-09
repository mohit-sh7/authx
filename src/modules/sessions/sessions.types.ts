// src/modules/sessions/sessions.types.ts

export interface SessionResponse {
  id: string;
  userId: string;
  projectId: string;
  ipAddress: string;
  userAgent: string;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface RevokeSessionInput {
  sessionId: string;
}

export interface CreateSessionInput {
  userId: string;
  projectId: string;
  ipAddress: string;
  userAgent: string;
  ttlDays: number;
}
