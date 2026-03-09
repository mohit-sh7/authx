// src/services/audit.service.ts
import prisma from "../config/prisma.js";
import { AuditEventType, Prisma } from "@prisma/client";

interface AuditInput {
  projectId: string;
  event: AuditEventType;
  userId?: string;
  metadata?: Prisma.InputJsonValue;
}

export const auditService = {
  async log(input: AuditInput) {
    try {
      await prisma.auditLog.create({
        data: {
          projectId: input.projectId,
          event: input.event,
          ...(input.userId && { userId: input.userId }),
          ...(input.metadata !== undefined && { metadata: input.metadata }),
        },
      });
    } catch (err) {
      console.error("Audit logging failed:", err);
    }
  },
};
