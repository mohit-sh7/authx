// src/middlewares/corsPerProject.ts
import { Request, Response, NextFunction } from "express";
import { env } from "../config/env.js";

function getAllowedOrigins(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((o): o is string => typeof o === "string");
}

export function corsPerProject(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const origin = req.headers.origin;
  const projectOrigins = getAllowedOrigins(req.project?.allowedOrigins);

  if (origin && projectOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
  } else if (req.method === "OPTIONS" && origin) {
    // Before authenticateProject runs on preflight, allow configured CORS_ORIGIN
    if (origin === env.CORS_ORIGIN) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Vary", "Origin");
    }
  }

  if (req.method === "OPTIONS") {
    res.setHeader(
      "Access-Control-Allow-Methods",
      "GET,POST,PUT,PATCH,DELETE,OPTIONS"
    );
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type,Authorization,x-project-key,x-org-id,x-org-key"
    );
    return res.status(204).end();
  }

  next();
}
