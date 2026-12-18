// src/modules/apiKeys/apiKeys.controller.ts

import type { Request, Response, NextFunction } from "express";
import { apiKeyService } from "./apiKeys.service.js";
import { assertOrgOwnership } from "../../services/authorization.service.js";

export async function createOrgKey(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const actor = req.platformUser;
    if (!actor) {
      return res.status(401).json({ error: "UNAUTHENTICATED" });
    }

    const { projectId, orgId, name, scopes } = req.body;

    if (
      typeof projectId !== "string" ||
      typeof orgId !== "string" ||
      typeof name !== "string" ||
      !name.trim()
    ) {
      return res.status(400).json({
        error: "PROJECT_ID_ORG_ID_NAME_REQUIRED",
      });
    }

    if (!Array.isArray(scopes)) {
      return res.status(400).json({
        error: "SCOPES_MUST_BE_ARRAY",
      });
    }

    await assertOrgOwnership(orgId, actor.id, projectId);

    const result = await apiKeyService.create({
      projectId,
      orgId,
      name: name.trim(),
      scopes: scopes.filter((s): s is string => typeof s === "string"),
      type: "ORG_SERVICE",
    });

    const { keyHash: _keyHash, ...safeKey } = result.apiKey;

    return res.status(201).json({
      key: safeKey,
      fullKey: result.secret,
    });
  } catch (error) {
    next(error);
  }
}

export async function listOrgKeys(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const actor = req.platformUser;
    if (!actor) {
      return res.status(401).json({ error: "UNAUTHENTICATED" });
    }

    const orgId = req.query.orgId;
    if (typeof orgId !== "string" || !orgId) {
      return res.status(400).json({ error: "ORG_ID_REQUIRED" });
    }

    const org = await assertOrgOwnership(orgId, actor.id);
    const keys = await apiKeyService.listOrgKeys(org.projectId, orgId);

    return res.json({ keys });
  } catch (error) {
    next(error);
  }
}

export async function revokeOrgKey(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const actor = req.platformUser;
    if (!actor) {
      return res.status(401).json({ error: "UNAUTHENTICATED" });
    }

    const orgId = req.body?.orgId || req.query?.orgId;
    const keyId = req.params.keyId;

    if (typeof orgId !== "string" || typeof keyId !== "string") {
      return res.status(400).json({
        error: "ORG_ID_AND_KEY_ID_REQUIRED",
      });
    }

    const org = await assertOrgOwnership(orgId, actor.id);
    await apiKeyService.revokeOrgKey(org.projectId, orgId, keyId);

    return res.status(204).end();
  } catch (error) {
    next(error);
  }
}
