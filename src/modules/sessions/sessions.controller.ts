// src/modules/sessions/sessions.controller.ts

import type { Request, Response, NextFunction } from "express";
import { sessionsService } from "./sessions.service.js";

/**
 * GET /sessions
 */
export const listSessions = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const user = req.user;
    if (!user) throw new Error("UNAUTHENTICATED");

    const sessions = await sessionsService.listUserSessions(user.id);

    return res.status(200).json({
      data: sessions,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /sessions/:sessionId
 */
export const revokeSession = async (
  req: Request<{ sessionId: string }>,
  res: Response,
  next: NextFunction
) => {
  try {
    const user = req.user;
    if (!user) throw new Error("UNAUTHENTICATED");

    const { sessionId } = req.params;

    await sessionsService.revokeSession(sessionId, user.id);

    return res.status(200).json({
      status: "SESSION_REVOKED",
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /sessions
 * Revoke all except current
 */
export const revokeOtherSessions = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const user = req.user;
    if (!user) throw new Error("UNAUTHENTICATED");

    const currentSessionId = req.sessionId;
    if (!currentSessionId) {
      throw new Error("SESSION_CONTEXT_MISSING");
    }

    await sessionsService.revokeAll(
      user.id,
      currentSessionId
    );

    return res.status(200).json({
      status: "OTHER_SESSIONS_REVOKED",
    });
  } catch (error) {
    next(error);
  }
};