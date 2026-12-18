// src/modules/sessions/devices.controller.ts

import type { Request, Response, NextFunction } from "express";
import { sessionsService } from "./sessions.service.js";
import { AppError } from "../../shared/errors.js";

export const listDevices = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const user = req.user;
    if (!user) {
      throw new AppError("UNAUTHENTICATED", 401);
    }

    const sessions = await sessionsService.listUserSessions(user.id);

    return res.status(200).json({
      devices: sessions.map((s) => ({
        id: s.id,
        ipAddress: s.ipAddress,
        userAgent: s.userAgent,
        createdAt: s.createdAt,
        expiresAt: s.expiresAt,
      })),
    });
  } catch (error) {
    next(error);
  }
};
