// src/modules/audit/audit.controller.ts

import type { Request, Response, NextFunction } from "express";
import { AuditEventType } from "@prisma/client";
import { formatAuditLogsCsv, queryAuditLogs } from "./audit.service.js";
import type { AuditQueryInput } from "./audit.types.js";
import { assertProjectOwnership } from "../../services/authorization.service.js";

function parseAuditQuery(req: Request, maxLimit = 200): AuditQueryInput {
  const rawEvent = req.query.event;
  const event =
    typeof rawEvent === "string" &&
    Object.values(AuditEventType).includes(rawEvent as AuditEventType)
      ? (rawEvent as AuditEventType)
      : undefined;

  const userId =
    typeof req.query.userId === "string" ? req.query.userId : undefined;
  const search =
    typeof req.query.search === "string" ? req.query.search : undefined;
  const cursor =
    typeof req.query.cursor === "string" ? req.query.cursor : undefined;

  const rawLimit = Number(req.query.limit ?? Math.min(100, maxLimit));
  const limit = Number.isNaN(rawLimit)
    ? Math.min(100, maxLimit)
    : Math.min(Math.max(rawLimit, 1), maxLimit);

  const parsedFrom =
    typeof req.query.from === "string" ? new Date(req.query.from) : undefined;
  const from =
    parsedFrom && !Number.isNaN(parsedFrom.getTime()) ? parsedFrom : undefined;

  const parsedTo =
    typeof req.query.to === "string" ? new Date(req.query.to) : undefined;
  const to =
    parsedTo && !Number.isNaN(parsedTo.getTime()) ? parsedTo : undefined;

  const input: AuditQueryInput = { limit };
  if (event) input.event = event;
  if (userId) input.userId = userId;
  if (search) input.search = search;
  if (cursor) input.cursor = cursor;
  if (from) input.from = from;
  if (to) input.to = to;

  return input;
}

export const getAuditLogs = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const actor = req.platformUser;
    if (!actor) {
      return res.status(401).json({ error: "UNAUTHENTICATED" });
    }

    const projectId = req.query.projectId;
    if (typeof projectId !== "string" || !projectId) {
      return res.status(400).json({ error: "PROJECT_ID_REQUIRED" });
    }

    await assertProjectOwnership(projectId, actor.id);

    const result = await queryAuditLogs(projectId, parseAuditQuery(req));
    return res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const exportAuditLogs = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const actor = req.platformUser;
    if (!actor) {
      return res.status(401).json({ error: "UNAUTHENTICATED" });
    }

    const projectId = req.query.projectId;
    if (typeof projectId !== "string" || !projectId) {
      return res.status(400).json({ error: "PROJECT_ID_REQUIRED" });
    }

    await assertProjectOwnership(projectId, actor.id);

    const { events } = await queryAuditLogs(projectId, parseAuditQuery(req, 1000));
    const csv = formatAuditLogsCsv(events);

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="audit-logs.csv"'
    );
    return res.status(200).send(csv);
  } catch (error) {
    next(error);
  }
};
