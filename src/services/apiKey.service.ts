// src/services/apiKey.service.ts
import  prisma  from "../config/prisma.js";
import crypto from "node:crypto";
import type { ApiKeyType } from "@prisma/client";

/* =========================
   CRYPTO HELPERS
========================= */
function generateRawKey(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(32).toString("hex")}`;
}

function extractPrefix(rawKey: string): string | null {
  const idx = rawKey.indexOf("_");
  return idx === -1 ? null : rawKey.slice(0, idx);
}

function hashKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

function verifyKey(rawKey: string, storedHash: string): boolean {
  const hashed = hashKey(rawKey);

if (hashed.length !== storedHash.length) {
  return false;
}

return crypto.timingSafeEqual(
  Buffer.from(hashed),
  Buffer.from(storedHash)
);
}
/* =========================
   PERSISTENCE
========================= */
async function create(input: {
  projectId: string;
  orgId?: string;
  type: ApiKeyType;
}) {
  const prefix =
    input.type === "PROJECT_PUBLIC" ? "pk" :
    input.type === "PROJECT_SECRET" ? "sk" :
    input.type === "ORG_SERVICE" ? "org" :
    "wh";

  const rawKey = generateRawKey(prefix);
  const keyHash = hashKey(rawKey);

  const apiKey = await prisma.apiKey.create({
    data: {
      projectId: input.projectId,
      orgId: input.orgId ?? null,
      type: input.type,
      keyHash,
      prefix,
    },
  });

  return { apiKey, secret: rawKey };
}

async function listOrgKeys(projectId: string, orgId: string) {
  return prisma.apiKey.findMany({
    where: { projectId, orgId },
    orderBy: { createdAt: "desc" },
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
    throw new Error("API_KEY_NOT_FOUND");
  }
}

/* =========================
   EXPORT
========================= */
export const apiKeyService = {
  generateRawKey,
  extractPrefix,
  hashKey,
  verifyKey,
  create,
  listOrgKeys,
  revokeOrgKey,
  };


