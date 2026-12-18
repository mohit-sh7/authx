// src/modules/audit/audit.service.ts

import prisma from "../../config/prisma.js";
import type { AuditQueryInput, AuditLogResponse } from "./audit.types.js";

function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  // Neutralize spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function formatAuditLogsCsv(events: AuditLogResponse[]): string {
  const header = ["id", "event", "userId", "metadata", "createdAt"].join(",");
  const rows = events.map((e) =>
    [
      csvCell(e.id),
      csvCell(e.event),
      csvCell(e.userId ?? ""),
      csvCell(e.metadata ? JSON.stringify(e.metadata) : ""),
      csvCell(e.createdAt.toISOString()),
    ].join(",")
  );
  return [header, ...rows].join("\n");
}

export async function queryAuditLogs(
  projectId: string,
  input: AuditQueryInput
): Promise<{
  events: AuditLogResponse[];
  total: number;
}> {
  const where: any = {
    projectId,
  };

  if (input.event) {
    where.event = input.event;
  }

  if (input.from || input.to) {
    where.createdAt = {
      ...(input.from ? { gte: input.from } : {}),
      ...(input.to ? { lte: input.to } : {}),
    };
  }

  if (input.userId) {
    where.userId = input.userId;
  }

  const take = input.limit ?? 100;
  const search = input.search?.trim().toLowerCase();

  if (search) {
    const allLogs = await prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 1000,
    });

    const matched = allLogs
      .map((log) => ({
        id: log.id,
        event: log.event,
        userId: log.userId,
        metadata: log.metadata,
        createdAt: log.createdAt,
      }))
      .filter(
        (e) =>
          e.event.toLowerCase().includes(search) ||
          (e.userId ?? "").toLowerCase().includes(search) ||
          JSON.stringify(e.metadata ?? "").toLowerCase().includes(search)
      );

    const startIdx = input.cursor
      ? Math.max(0, matched.findIndex((e) => e.id === input.cursor) + 1)
      : 0;

    return {
      total: matched.length,
      events: matched.slice(startIdx, startIdx + take),
    };
  }

  const [logs, total] = await prisma.$transaction([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take,
      ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
    }),
    prisma.auditLog.count({ where }),
  ]);

  const events = logs.map((log) => ({
    id: log.id,
    event: log.event,
    userId: log.userId,
    metadata: log.metadata,
    createdAt: log.createdAt,
  }));

  return {
    total,
    events,
  };
}
