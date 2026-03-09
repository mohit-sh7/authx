// src/modules/auth/auth.controller.ts

import type { Request, Response } from "express";
import { loginSchema } from "./auth.validators.js";
import { login as loginService } from "./auth.service.js";

function buildDevice(req: Request): { ip: string; userAgent?: string } {
  const ip = req.ip ?? "0.0.0.0";
  const ua = req.headers["user-agent"];

  if (typeof ua === "string") {
    return {
      ip,
      userAgent: ua,
    };
  }

  return { ip };
}

export const login = async (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: { code: "VALIDATION_ERROR" },
    });
  }

  if (!req.project) {
    return res.status(401).json({
      error: { code: "PROJECT_CONTEXT_MISSING" },
    });
  }

  const { identifier, credential } = parsed.data;

  const result = await loginService(
    req.project,
    { identifier, password: credential },
    buildDevice(req)
  );

  res.cookie("refresh_token", result.refreshToken, {
    httpOnly: true,
    secure: false,   // ← IMPORTANT
    sameSite: "lax", // ← IMPORTANT
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });

  return res.status(200).json({
    status: "SESSION_ISSUED",
    accessToken: result.accessToken,
    expiresIn: 900,
  });
};