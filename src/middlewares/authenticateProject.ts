// src/middlewares/authenticateProject.ts
import { Request, Response, NextFunction } from "express";
import prisma from "../config/prisma.js";
import { apiKeyService } from "../services/apiKey.service.js";
import { ApiKeyType } from "@prisma/client";

export async function authenticateProject(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const rawKey = req.headers["x-project-key"];

    if (!rawKey || typeof rawKey !== "string") {
      return res.status(401).json({ error: "PROJECT_KEY_REQUIRED" });
    }

    const prefix = apiKeyService.extractPrefix(rawKey);
    if (!prefix) {
      return res.status(401).json({ error: "INVALID_PROJECT_KEY" });
    }

    const record = await prisma.apiKey.findFirst({
      where: {
        prefix,
        type: {
          in: [ApiKeyType.PROJECT_PUBLIC, ApiKeyType.PROJECT_SECRET],
        },
        revokedAt: null,
      },
      include: { project: true },
    });

    if (!record || !apiKeyService.verifyKey(rawKey, record.keyHash)) {
      return res.status(401).json({ error: "INVALID_PROJECT_KEY" });
    }

    req.project = record.project;
    req.projectKey = record;

    next();
  } catch (err) {
    next(err);
  }
}