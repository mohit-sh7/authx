// src/middlewares/authenticateUser.ts
import { Request, Response, NextFunction } from "express";
import { tokenService } from "../services/token.service.js";
import prisma from "../config/prisma.js";

export async function authenticateUser(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const auth = req.headers.authorization;
    if (!auth?.startsWith("Bearer ")) {
      return res.status(401).json({ error: "TOKEN_REQUIRED" });
    }

    const token = auth.slice(7);
    const payload = tokenService.verifyAccessToken(token);

    const session = await prisma.session.findFirst({
      where: {
        id: payload.sessionId,
        status: "ACTIVE",
        projectId: payload.projectId,
      },
      include: { user: true },
    });

    if (!session) {
      return res.status(401).json({ error: "SESSION_INVALID" });
    }

    req.user = session.user;
    req.session = session;

    next();
  } catch {
    return res.status(401).json({ error: "TOKEN_INVALID" });
  }
}