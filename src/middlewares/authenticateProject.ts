// src/middlewares/authenticateProject.ts
import { Request, Response, NextFunction } from "express";
import { apiKeyService } from "../services/apiKey.service.js";
import { ApiKeyType } from "@prisma/client";

export async function authenticateProject(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    // Allow CORS preflight requests to pass through to corsPerProject
    if (req.method === "OPTIONS") {
      return next();
    }

    const rawKey = req.headers["x-project-key"];

    if (!rawKey || typeof rawKey !== "string") {
      return res.status(401).json({ error: "PROJECT_KEY_REQUIRED" });
    }

    const record = await apiKeyService.findActiveKey(rawKey, [
      ApiKeyType.PROJECT_PUBLIC,
      ApiKeyType.PROJECT_SECRET,
    ]);

    if (!record) {
      return res.status(401).json({ error: "INVALID_PROJECT_KEY" });
    }

    req.project = record.project;
    req.projectKey = record;

    next();
  } catch (err) {
    next(err);
  }
}
