import type { Project } from "@prisma/client"
import prisma from "../../config/prisma.js"
import type {
  AuditQueryInput,
  AuditLogResponse,
} from "./audit.types.js"

export async function queryAuditLogs(
  project: Project,
  input: AuditQueryInput
): Promise<{ events: AuditLogResponse[]; total: number }> {
  const where: any = {
    projectId: project.id,
  }

  if (input.event) {
    where.event = input.event
  }

  if (input.from || input.to) {
    where.createdAt = {
      ...(input.from ? { gte: input.from } : {}),
      ...(input.to ? { lte: input.to } : {}),
    }
  }

  if (input.userId) {
    where.userId = input.userId
  }

  const [logs, total] = await prisma.$transaction([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: input.limit ?? 100,
    }),
    prisma.auditLog.count({ where }),
  ])

  return {
    total,
    events: logs.map((log) => ({
      id: log.id,
      event: log.event,
      userId: log.userId,
      metadata: log.metadata,
      createdAt: log.createdAt,
    })),
  }
}