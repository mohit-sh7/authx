// src/middlewares/authenticateOrgKey.ts
import { Request, Response, NextFunction } from "express";
import { apiKeyService } from "../services/apiKey.service.js";
import { ApiKeyType } from "@prisma/client";

export async function authenticateOrgKey(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const rawKey = req.headers["x-org-key"];

    if (!rawKey || typeof rawKey !== "string") {
      return res.status(401).json({ error: "ORG_KEY_REQUIRED" });
    }

    const record = await apiKeyService.findActiveKey(rawKey, [
      ApiKeyType.ORG_SERVICE,
    ]);

    if (!record) {
      return res.status(401).json({ error: "INVALID_ORG_KEY" });
    }

    if (req.project && record.projectId !== req.project.id) {
      return res.status(401).json({ error: "INVALID_ORG_KEY" });
    }

    req.project = record.project;
    req.orgKey = record;

    next();
  } catch (err) {
    next(err);
  }
}
