import type { ApiKey, ApiKeyType } from "@prisma/client";

export interface CreateOrgApiKeyInput {
  type: ApiKeyType;
}

export interface OrgApiKeyResponse {
  id: ApiKey["id"];
  type: ApiKey["type"];
  prefix: ApiKey["prefix"];
  createdAt: ApiKey["createdAt"];
  revokedAt: ApiKey["revokedAt"];
}

export interface CreateOrgApiKeyResult {
  apiKey: OrgApiKeyResponse;
  secret: string;
}
