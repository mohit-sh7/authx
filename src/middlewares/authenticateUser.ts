// src/middlewares/authenticateUser.ts
import { Request, Response, NextFunction } from "express";
import { tokenService } from "../services/token.service.js";
import { sessionService } from "../services/session.service.js";

export async function authenticateUser(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader?.startsWith("Bearer ")) {
      return res.status(401).json({ error: "UNAUTHORIZED" });
    }

    const token = authHeader.slice(7).trim();

    let payload: ReturnType<typeof tokenService.verifyAccessToken>;
    try {
      payload = tokenService.verifyAccessToken(token);
    } catch {
      return res.status(401).json({ error: "INVALID_TOKEN" });
    }

    if (!req.project || payload.projectId !== req.project.id) {
      return res.status(401).json({ error: "UNAUTHORIZED" });
    }

    const session = await sessionService.getActive(
      payload.sessionId,
      payload.projectId
    );

    if (!session || session.userId !== payload.sub) {
      return res.status(401).json({ error: "SESSION_EXPIRED" });
    }

    req.user = session.user;
    req.session = session;
    req.sessionId = session.id;
    req.mfaVerified = Boolean(payload.mfaVerified);

    next();
  } catch (err) {
    next(err);
  }
}
