import type { Request, Response } from "express";
import {
  createOrgApiKey,
  listOrgApiKeys,
  revokeOrgApiKey,
} from "./apiKeys.service.js";

export async function createOrgKey(req: Request, res: Response) {
  const organization = req.organization!;
  const actor = req.user!;

  const result = await createOrgApiKey(organization, actor, {
    type: req.body.type,
  });

  res.status(201).json({
    apiKey: result.apiKey,
    secret: result.secret,
    warning: "Store this key securely. It will not be shown again.",
  });
}

export async function listOrgKeys(req: Request, res: Response) {
  const organization = req.organization!;
  const keys = await listOrgApiKeys(organization);

  res.json({ data: keys });
}

export async function revokeOrgKey(req: Request, res: Response) {
  const organization = req.organization!;
  const actor = req.user!;

  const rawKeyId = req.params.keyId;

  if (typeof rawKeyId !== "string") {
    throw new Error("INVALID_KEY_ID");
  }

  await revokeOrgApiKey(organization, actor, rawKeyId);

  res.status(204).end();
}
