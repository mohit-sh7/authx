// src/middlewares/requireMfa.ts
import { Request, Response, NextFunction } from "express";

export function requireMfa(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (!req.mfaVerified) {
    return res.status(403).json({
      error: "MFA_REQUIRED",
      action: "STEP_UP",
    });
  }

  next();
}
