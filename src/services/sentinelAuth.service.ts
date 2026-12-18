// src/services/sentinelAuth.service.ts
import prisma from "../config/prisma.js";
import { sessionService } from "./session.service.js";
import {
  tokenService,
  SENTINEL_ROLES,
  type SentinelRole,
} from "./token.service.js";
import { AppError } from "../shared/errors.js";

const ROLE_ALIASES: Record<string, SentinelRole> = {
  viewer: "viewer",
  analyst: "analyst",
  member: "analyst",
  approver: "approver",
  admin: "admin",
  owner: "admin",
};

/**
 * Normalizes AuthX organization membership roles into SentinelMCP's
 * canonical 4-tier RBAC role set (`viewer | analyst | approver | admin`).
 */
export function normalizeSentinelRole(role: string): SentinelRole {
  return ROLE_ALIASES[role.toLowerCase()] ?? "viewer";
}

export function isSentinelRole(role: string): role is SentinelRole {
  return (SENTINEL_ROLES as readonly string[]).includes(role);
}

/**
 * Resolves the user's active tenant (`organizationId`) and normalized role
 * within the given project for inclusion in 15-minute AuthX JWTs.
 */
export async function resolveUserTenantClaims(
  userId: string,
  projectId: string,
  preferredTenantId?: string
): Promise<{ tenant_id?: string; role?: SentinelRole }> {
  const membership = await prisma.membership.findFirst({
    where: {
      userId,
      ...(preferredTenantId ? { organizationId: preferredTenantId } : {}),
      organization: {
        projectId,
        deletedAt: null,
      },
    },
    orderBy: { createdAt: "asc" },
  });

  if (!membership) {
    return {};
  }

  return {
    tenant_id: membership.organizationId,
    role: normalizeSentinelRole(membership.role),
  };
}

export interface JitVerifyInput {
  token: string;
  requiredRoles?: SentinelRole[] | undefined;
  tenantId?: string | undefined;
  projectId?: string | undefined;
}

export interface JitVerifyResult {
  valid: true;
  user_id: string;
  session_id: string;
  project_id: string;
  tenant_id?: string | undefined;
  role: SentinelRole;
  mfa_verified: boolean;
}

/**
 * Performs live Just-in-Time (JIT) authorization verification for
 * SentinelMCP HITL resume (`reverify_auth_and_execute`):
 * 1. Verifies JWT signature & expiration.
 * 2. Checks active non-revoked session in Redis/DB.
 * 3. Checks live tenant match & live DB membership role (fails closed 403 if revoked).
 */
export async function verifyJitAuthorization(
  input: JitVerifyInput
): Promise<JitVerifyResult> {
  let payload: ReturnType<typeof tokenService.verifyAccessToken>;
  try {
    payload = tokenService.verifyAccessToken(input.token);
  } catch {
    throw new AppError("INVALID_TOKEN", 401);
  }

  if (input.projectId && payload.projectId !== input.projectId) {
    throw new AppError("UNAUTHORIZED", 401);
  }

  const session = await sessionService.getActive(
    payload.sessionId,
    payload.projectId
  );
  if (!session || session.userId !== payload.sub || session.user.deletedAt) {
    throw new AppError("SESSION_EXPIRED", 401);
  }

  const targetTenantId = input.tenantId ?? payload.tenant_id;
  if (input.tenantId && payload.tenant_id && input.tenantId !== payload.tenant_id) {
    throw new AppError("TENANT_MISMATCH", 403);
  }

  if (!targetTenantId) {
    throw new AppError("TENANT_CONTEXT_REQUIRED", 403);
  }

  const membership = await prisma.membership.findUnique({
    where: {
      userId_organizationId: {
        userId: payload.sub,
        organizationId: targetTenantId,
      },
    },
    include: {
      organization: true,
    },
  });

  if (
    !membership ||
    membership.organization.deletedAt !== null ||
    membership.organization.projectId !== payload.projectId
  ) {
    throw new AppError("INSUFFICIENT_ROLE", 403);
  }

  const liveRole = normalizeSentinelRole(membership.role);
  if (
    input.requiredRoles &&
    input.requiredRoles.length > 0 &&
    !input.requiredRoles.includes(liveRole)
  ) {
    throw new AppError("INSUFFICIENT_ROLE", 403);
  }

  return {
    valid: true,
    user_id: payload.sub,
    session_id: payload.sessionId,
    project_id: payload.projectId,
    tenant_id: targetTenantId,
    role: liveRole,
    mfa_verified: Boolean(payload.mfaVerified),
  };
}
