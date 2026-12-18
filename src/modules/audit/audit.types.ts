import type { AuditEventType, AuditLog } from "@prisma/client";

export interface AuditQueryInput {
  event?: AuditEventType;
  from?: Date;
  to?: Date;
  limit?: number;
  cursor?: string;
  userId?: string;
  search?: string;
}

export interface AuditLogResponse {
  id: AuditLog["id"];
  event: AuditLog["event"];
  userId: AuditLog["userId"];
  metadata: AuditLog["metadata"];
  createdAt: AuditLog["createdAt"];
}
