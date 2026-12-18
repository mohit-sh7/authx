// src/modules/sessions/sessions.controller.ts

import type { Request, Response, NextFunction } from "express";
import { sessionsService } from "./sessions.service.js";
import { assertProjectOwnership } from "../../services/authorization.service.js";

export const listSessions = async (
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
    const sessions = await sessionsService.listProjectSessions(projectId);

    return res.status(200).json({ data: sessions });
  } catch (error) {
    next(error);
  }
};

export const revokeSession = async (
  req: Request<{ sessionId: string }>,
  res: Response,
  next: NextFunction
) => {
  try {
    const actor = req.platformUser;
    if (!actor) {
      return res.status(401).json({ error: "UNAUTHENTICATED" });
    }

    const projectId = req.body?.projectId ?? req.query?.projectId;
    const { sessionId } = req.params;

    if (typeof projectId !== "string" || typeof sessionId !== "string") {
      return res.status(400).json({
        error: "PROJECT_ID_AND_SESSION_ID_REQUIRED",
      });
    }

    await assertProjectOwnership(projectId, actor.id);
    await sessionsService.revokeProjectSession(sessionId, projectId);

    return res.status(200).json({ status: "SESSION_REVOKED" });
  } catch (error) {
    next(error);
  }
};

export const revokeOtherSessions = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const actor = req.platformUser;
    if (!actor) {
      return res.status(401).json({ error: "UNAUTHENTICATED" });
    }

    const projectId = req.body?.projectId ?? req.query?.projectId;
    if (typeof projectId !== "string" || !projectId) {
      return res.status(400).json({ error: "PROJECT_ID_REQUIRED" });
    }

    await assertProjectOwnership(projectId, actor.id);
    await sessionsService.revokeAllProjectSessions(projectId);

    return res.status(200).json({
      status: "ALL_PROJECT_SESSIONS_REVOKED",
    });
  } catch (error) {
    next(error);
  }
};
