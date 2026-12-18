// src/middlewares/authenticatePlatformUser.ts

import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import prisma from "../config/prisma.js";
import { env } from "../config/env.js";

export async function authenticatePlatformUser(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader) {
      return res.status(401).json({
        error: { code: "AUTH_HEADER_MISSING" },
      });
    }

    const parts = authHeader.trim().split(/\s+/);

    if (parts.length !== 2 || parts[0] !== "Bearer" || !parts[1]) {
      return res.status(401).json({
        error: { code: "INVALID_AUTH_HEADER" },
      });
    }

    const token = parts[1].trim();

    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as {
      sub: string;
      type: string;
    };

    if (payload.type !== "platform") {
      return res.status(401).json({
        error: { code: "INVALID_TOKEN_TYPE" },
      });
    }

    const user = await prisma.platformUser.findUnique({
      where: { id: payload.sub },
    });

    if (!user) {
      return res.status(401).json({
        error: { code: "USER_NOT_FOUND" },
      });
    }

    req.platformUser = user;

    next();
  } catch {
    return res.status(401).json({
      error: { code: "INVALID_TOKEN" },
    });
  }
}
