// src/services/apiKey.service.ts
import prisma from "../config/prisma.js";
import crypto from "node:crypto";
import type { ApiKeyType } from "@prisma/client";
import { AppError } from "../shared/errors.js";

const KEY_TYPE_PREFIX: Record<ApiKeyType, string> = {
  PROJECT_PUBLIC: "pk_live",
  PROJECT_SECRET: "sk_live",
  ORG_SERVICE: "org_srv",
  ORG_WEBHOOK: "wh",
};

function generateRawKey(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(32).toString("hex")}`;
}

function extractPrefix(rawKey: string): string | null {
  if (!rawKey || !rawKey.includes("_")) return null;
  return rawKey.slice(0, 12);
}

function hashKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

function verifyKey(rawKey: string, storedHash: string): boolean {
  const hashed = hashKey(rawKey);
  if (hashed.length !== storedHash.length) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(hashed), Buffer.from(storedHash));
}

async function findActiveKey(rawKey: string, allowedTypes: ApiKeyType[]) {
  const keyHash = hashKey(rawKey);
  const record = await prisma.apiKey.findFirst({
    where: {
      keyHash,
      type: { in: allowedTypes },
      revokedAt: null,
      project: { deletedAt: null },
    },
    include: { project: true },
  });

  if (!record || !verifyKey(rawKey, record.keyHash)) {
    return null;
  }

  return record;
}

async function create(input: {
  projectId: string;
  orgId?: string;
  name?: string;
  scopes?: string[];
  type: ApiKeyType;
}) {
  const prefixLabel = KEY_TYPE_PREFIX[input.type];
  const rawKey = generateRawKey(prefixLabel);
  const keyHash = hashKey(rawKey);
  const prefix = rawKey.slice(0, 12);

  const apiKey = await prisma.apiKey.create({
    data: {
      projectId: input.projectId,
      orgId: input.orgId ?? null,
      type: input.type,
      name: input.name ?? null,
      scopes: input.scopes ?? [],
      keyHash,
      prefix,
    },
  });

  return { apiKey, secret: rawKey };
}

async function listOrgKeys(projectId: string, orgId: string) {
  return prisma.apiKey.findMany({
    where: { projectId, orgId, revokedAt: null },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      projectId: true,
      orgId: true,
      type: true,
      name: true,
      scopes: true,
      prefix: true,
      createdAt: true,
      revokedAt: true,
    },
  });
}

async function revokeOrgKey(
  projectId: string,
  orgId: string,
  apiKeyId: string
): Promise<void> {
  const result = await prisma.apiKey.updateMany({
    where: { id: apiKeyId, projectId, orgId, revokedAt: null },
    data: { revokedAt: new Date() },
  });

  if (result.count === 0) {
    throw new AppError("API_KEY_NOT_FOUND", 404);
  }
}

export const apiKeyService = {
  generateRawKey,
  extractPrefix,
  hashKey,
  verifyKey,
  findActiveKey,
  create,
  listOrgKeys,
  revokeOrgKey,
};
