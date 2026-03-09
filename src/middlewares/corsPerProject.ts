// src/middlewares/corsPerProject.ts
import { Request, Response, NextFunction } from "express";

export function corsPerProject(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const origin = req.headers.origin;
  const allowed = req.project?.allowedOrigins ?? [];

  if (origin && allowed.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
  }

  next();
}