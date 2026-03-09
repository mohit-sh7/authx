// src/middlewares/authenticateOrgKey.ts

import { Request, Response, NextFunction } from "express";
import { ApiKeyType } from "@prisma/client";
import prisma from "../config/prisma.js";
import { apiKeyService } from "../services/apiKey.service.js";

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

    // Extract prefix (e.g. org_svc, org_wh)
    const prefix = apiKeyService.extractPrefix(rawKey);
    if (!prefix) {
      return res.status(401).json({ error: "INVALID_ORG_KEY_FORMAT" });
    }

    // Lookup by prefix (indexed) + strict constraints
    const record = await prisma.apiKey.findFirst({
      where: {
        prefix,
        revokedAt: null,
        type: {
          in: [ApiKeyType.ORG_SERVICE, ApiKeyType.ORG_WEBHOOK],
        },
      },
      include: {
        organization: true,
      },
    });

    if (!record) {
      return res.status(401).json({ error: "INVALID_ORG_KEY" });
    }

    // Constant-time verification
    const isValid = apiKeyService.verifyKey(rawKey, record.keyHash);
    if (!isValid) {
      return res.status(401).json({ error: "INVALID_ORG_KEY" });
    }

    // 🚨 organization is nullable in Prisma — MUST NARROW
    if (!record.organization) {
      return res.status(401).json({ error: "ORG_CONTEXT_INVALID" });
    }

    // Attach scoped context
    req.orgKey = record;
    req.organization = record.organization;

    next();
  } catch (err) {
    next(err);
  }
}
