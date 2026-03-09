// src/modules/projects/projects.types.ts

export interface CreateProjectDto {
  name: string;
  allowedOrigins?: string[];
}

export interface ProjectKeysResult {
  publicKey: string;
  secretKey: string;
}

export interface ProjectPublicConfig {
  id: string;
  name: string;
  allowedOrigins: string[];
  authMethods: string[];
}
