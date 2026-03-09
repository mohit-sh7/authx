// src/middlewares/requestLogger.ts
import { Request, Response, NextFunction } from "express";

export function requestLogger(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  console.info({
    method: req.method,
    path: req.path,
    projectId: req.project?.id,
    userId: req.user?.id,
    ip: req.ip,
  });

  next();
}