// src/modules/apiKeys/apiKeys.service.ts
import type { ApiKey, Organization, User } from "@prisma/client";
import { apiKeyService } from "../../services/apiKey.service.js";
import { auditService } from "../../services/audit.service.js";
import type {
  CreateOrgApiKeyInput,
  CreateOrgApiKeyResult,
  OrgApiKeyResponse,
} from "./apiKeys.types.js";

/* =========================
   CREATE ORG API KEY
========================= */
export async function createOrgApiKey(
  organization: Organization,
  actor: User,
  input: CreateOrgApiKeyInput
): Promise<CreateOrgApiKeyResult> {
  const { apiKey, secret } = await apiKeyService.create({
    projectId: organization.projectId,
    orgId: organization.id,
    type: input.type,
  });

  await auditService.log({
    projectId: organization.projectId,
    userId: actor.id,
    event: "API_KEY_CREATED",
    metadata: {
      apiKeyId: apiKey.id,
      orgId: organization.id,
      type: apiKey.type,
    },
  });

  return {
    apiKey: {
      id: apiKey.id,
      type: apiKey.type,
      prefix: apiKey.prefix,
      createdAt: apiKey.createdAt,
      revokedAt: apiKey.revokedAt,
    },
    secret,
  };
}

/* =========================
   LIST ORG API KEYS
========================= */
export async function listOrgApiKeys(
  organization: Organization
): Promise<OrgApiKeyResponse[]> {
  const keys: ApiKey[] = await apiKeyService.listOrgKeys(
    organization.projectId,
    organization.id
  );

  return keys.map((k: ApiKey) => ({
    id: k.id,
    type: k.type,
    prefix: k.prefix,
    createdAt: k.createdAt,
    revokedAt: k.revokedAt,
  }));
}

/* =========================
   REVOKE ORG API KEY
========================= */
export async function revokeOrgApiKey(
  organization: Organization,
  actor: User,
  apiKeyId: string
): Promise<void> {
  await apiKeyService.revokeOrgKey(
    organization.projectId,
    organization.id,
    apiKeyId
  );

  await auditService.log({
    projectId: organization.projectId,
    userId: actor.id,
    event: "API_KEY_REVOKED",
    metadata: {
      apiKeyId,
      orgId: organization.id,
    },
  });
}
