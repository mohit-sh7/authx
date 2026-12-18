// src/modules/auth/auth.service.ts

import crypto from "node:crypto";
import prisma from "../../config/prisma.js";
import { redis } from "../../config/redis.js";
import { env } from "../../config/env.js";
import { tokenService } from "../../services/token.service.js";
import { passwordService } from "../../services/password.service.js";
import { sessionService } from "../../services/session.service.js";
import { auditService } from "../../services/audit.service.js";
import { emailService } from "../../services/email.service.js";
import { sha256 } from "../../shared/crypto/hash.js";
import { AppError } from "../../shared/errors.js";
import type { Project } from "@prisma/client";
import { webhookService } from "../webhooks/webhooks.service.js";
import { mfaService } from "../mfa/mfa.service.js";
import { assertProviderEnabled } from "../projects/projects.config.js";
import { resolveUserTenantClaims } from "../../services/sentinelAuth.service.js";

const SESSION_TTL_DAYS = 30;
const REFRESH_TTL_SECONDS = SESSION_TTL_DAYS * 24 * 60 * 60;
const EPHEMERAL_TOKEN_TTL_SECONDS = 15 * 60;

/* ================= REGISTER ================= */

export async function register(
  project: Project,
  email: string,
  password: string
) {
  assertProviderEnabled(project.authConfig, "password");
  const normalizedEmail = email.trim().toLowerCase();

  const existing = await prisma.authMethod.findFirst({
    where: {
      projectId: project.id,
      identifier: normalizedEmail,
      deletedAt: null,
    },
  });

  if (existing) {
    throw new AppError("EMAIL_ALREADY_REGISTERED", 409);
  }

  const passwordHash = await passwordService.hash(password);

  const user = await prisma.$transaction(async (tx) => {
    const createdUser = await tx.user.create({
      data: {
        projectId: project.id,
      },
    });

    await tx.authMethod.create({
      data: {
        userId: createdUser.id,
        projectId: project.id,
        type: "PASSWORD",
        identifier: normalizedEmail,
        secretHash: passwordHash,
      },
    });

    return createdUser;
  });

  await webhookService.emitEvent(project.id, "user.created", {
    userId: user.id,
    email: normalizedEmail,
  });

  return {
    userId: user.id,
  };
}

/* ================= LOGIN ================= */

export async function login(
  project: Project,
  credentials: {
    identifier: string;
    password: string;
  },
  device: {
    ip: string;
    userAgent?: string;
  }
) {
  assertProviderEnabled(project.authConfig, "password");
  const normalizedIdentifier = credentials.identifier.trim().toLowerCase();

  const authMethod = await prisma.authMethod.findFirst({
    where: {
      projectId: project.id,
      identifier: normalizedIdentifier,
      type: "PASSWORD",
      deletedAt: null,
    },
    include: {
      user: true,
    },
  });

  if (
    !authMethod ||
    !authMethod.secretHash ||
    authMethod.user.deletedAt !== null
  ) {
    throw new AppError("INVALID_CREDENTIALS", 401);
  }

  const isValid = await passwordService.verify(
    credentials.password,
    authMethod.secretHash
  );

  if (!isValid) {
    throw new AppError("INVALID_CREDENTIALS", 401);
  }

  const session = await sessionService.create({
    userId: authMethod.userId,
    projectId: project.id,
    ipAddress: device.ip,
    ...(device.userAgent ? { userAgent: device.userAgent } : {}),
    ttlDays: SESSION_TTL_DAYS,
  });

  const refreshToken = tokenService.createRefreshToken(session.id);
  await sessionService.storeRefreshToken(
    session.id,
    refreshToken,
    REFRESH_TTL_SECONDS
  );

  await auditService.log({
    projectId: project.id,
    userId: authMethod.userId,
    event: "USER_LOGIN",
    metadata: { sessionId: session.id },
  });

  await webhookService.emitEvent(project.id, "session.created", {
    sessionId: session.id,
    userId: authMethod.userId,
    ip: device.ip,
    userAgent: device.userAgent ?? null,
  });

  await webhookService.emitEvent(project.id, "user.login", {
    userId: authMethod.userId,
    sessionId: session.id,
  });

  const mfaRequired = await mfaService.isMfaRequired(authMethod.userId);
  const tenantClaims = await resolveUserTenantClaims(
    authMethod.userId,
    project.id
  );

  const accessToken = tokenService.createAccessToken({
    sub: authMethod.userId,
    sessionId: session.id,
    projectId: project.id,
    ...tenantClaims,
    mfaVerified: false,
  });

  return {
    status: "SESSION_ISSUED",
    accessToken,
    refreshToken,
    expiresIn: 900,
    mfaRequired,
  };
}

/* ================= REFRESH ================= */

export async function refresh(project: Project, rawRefreshToken: string) {
  const sessionId = tokenService.parseRefreshToken(rawRefreshToken);
  if (!sessionId) {
    throw new AppError("INVALID_REFRESH_TOKEN", 401);
  }

  const session = await sessionService.getActive(sessionId, project.id);
  if (!session) {
    throw new AppError("SESSION_EXPIRED", 401);
  }

  const valid = await sessionService.verifyRefreshToken(
    sessionId,
    rawRefreshToken
  );
  if (!valid) {
    throw new AppError("INVALID_REFRESH_TOKEN", 401);
  }

  const nextRefreshToken = tokenService.createRefreshToken(session.id);
  await sessionService.storeRefreshToken(
    session.id,
    nextRefreshToken,
    REFRESH_TTL_SECONDS
  );

  const mfaVerified = await sessionService.isMfaVerified(session.id);
  const tenantClaims = await resolveUserTenantClaims(
    session.userId,
    project.id
  );

  const accessToken = tokenService.createAccessToken({
    sub: session.userId,
    sessionId: session.id,
    projectId: project.id,
    ...tenantClaims,
    mfaVerified,
  });

  return {
    accessToken,
    refreshToken: nextRefreshToken,
    expiresIn: 900,
  };
}

/* ================= LOGOUT ================= */

export async function logout(
  projectId: string,
  sessionId: string,
  userId: string
) {
  await sessionService.revoke(sessionId, projectId);
  await auditService.log({
    projectId,
    userId,
    event: "USER_LOGOUT",
    metadata: { sessionId },
  });
}

/* ================= CURRENT USER ================= */

export async function getCurrentUser(projectId: string, userId: string) {
  const authMethod = await prisma.authMethod.findFirst({
    where: {
      projectId,
      userId,
      identifier: { not: null },
      deletedAt: null,
    },
    select: { identifier: true },
  });

  const mfaRequired = await mfaService.isMfaRequired(userId);

  return {
    id: userId,
    projectId,
    email: authMethod?.identifier ?? null,
    mfaEnabled: mfaRequired,
  };
}

/* ================= PASSWORD RESET ================= */

export async function requestPasswordReset(project: Project, email: string) {
  const normalizedEmail = email.trim().toLowerCase();

  const authMethod = await prisma.authMethod.findFirst({
    where: {
      projectId: project.id,
      identifier: normalizedEmail,
      type: "PASSWORD",
      deletedAt: null,
    },
    include: { user: true },
  });

  if (!authMethod || authMethod.user.deletedAt !== null) {
    return;
  }

  const rawToken = crypto.randomBytes(32).toString("hex");
  const key = `auth:pwreset:${sha256(rawToken)}`;

  await redis.set(
    key,
    JSON.stringify({
      projectId: project.id,
      userId: authMethod.userId,
      authMethodId: authMethod.id,
    }),
    "EX",
    EPHEMERAL_TOKEN_TTL_SECONDS
  );

  const link = `${env.APP_URL}/reset-password?token=${encodeURIComponent(rawToken)}`;
  await emailService.sendPasswordReset(normalizedEmail, link);
}

export async function confirmPasswordReset(
  project: Project,
  rawToken: string,
  newPassword: string
) {
  const key = `auth:pwreset:${sha256(rawToken)}`;
  const raw = await redis.get(key);
  if (!raw) {
    throw new AppError("INVALID_RESET_TOKEN", 400);
  }

  let payload: { projectId: string; userId: string; authMethodId: string };
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new AppError("INVALID_RESET_TOKEN", 400);
  }

  if (payload.projectId !== project.id) {
    throw new AppError("INVALID_RESET_TOKEN", 400);
  }

  await redis.del(key);

  const newHash = await passwordService.hash(newPassword);

  await prisma.authMethod.update({
    where: { id: payload.authMethodId },
    data: { secretHash: newHash },
  });

  await sessionService.revokeAll(payload.userId, project.id);

  await auditService.log({
    projectId: project.id,
    userId: payload.userId,
    event: "PASSWORD_RESET",
  });
}

/* ================= MAGIC LINK ================= */

export async function requestMagicLink(project: Project, email: string) {
  assertProviderEnabled(project.authConfig, "magicLink");
  const normalizedEmail = email.trim().toLowerCase();
  const rawToken = crypto.randomBytes(32).toString("hex");
  const key = `auth:magic:${sha256(rawToken)}`;

  await redis.set(
    key,
    JSON.stringify({
      projectId: project.id,
      email: normalizedEmail,
    }),
    "EX",
    EPHEMERAL_TOKEN_TTL_SECONDS
  );

  const link = `${env.APP_URL}/magic-link?token=${encodeURIComponent(rawToken)}`;
  await emailService.sendMagicLink(normalizedEmail, link);
}

export async function verifyMagicLink(
  project: Project,
  rawToken: string,
  device: { ip: string; userAgent?: string }
) {
  assertProviderEnabled(project.authConfig, "magicLink");
  const key = `auth:magic:${sha256(rawToken)}`;
  const raw = await redis.get(key);
  if (!raw) {
    throw new AppError("INVALID_MAGIC_LINK", 400);
  }

  let payload: { projectId: string; email: string };
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new AppError("INVALID_MAGIC_LINK", 400);
  }

  if (payload.projectId !== project.id) {
    throw new AppError("INVALID_MAGIC_LINK", 400);
  }

  await redis.del(key);

  let authMethod = await prisma.authMethod.findFirst({
    where: {
      projectId: project.id,
      identifier: payload.email,
      deletedAt: null,
    },
    include: { user: true },
  });

  let userId: string;
  if (authMethod) {
    if (authMethod.user.deletedAt !== null) {
      throw new AppError("USER_DELETED", 404);
    }
    userId = authMethod.userId;
  } else {
    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { projectId: project.id },
      });
      await tx.authMethod.create({
        data: {
          userId: user.id,
          projectId: project.id,
          type: "MAGIC_LINK",
          identifier: payload.email,
        },
      });
      return user;
    });
    userId = created.id;

    await webhookService.emitEvent(project.id, "user.created", {
      userId,
      email: payload.email,
    });
  }

  const session = await sessionService.create({
    userId,
    projectId: project.id,
    ipAddress: device.ip,
    ...(device.userAgent ? { userAgent: device.userAgent } : {}),
    ttlDays: SESSION_TTL_DAYS,
  });

  const refreshToken = tokenService.createRefreshToken(session.id);
  await sessionService.storeRefreshToken(
    session.id,
    refreshToken,
    REFRESH_TTL_SECONDS
  );

  await auditService.log({
    projectId: project.id,
    userId,
    event: "MAGIC_LINK_USED",
    metadata: { sessionId: session.id },
  });

  await webhookService.emitEvent(project.id, "session.created", {
    sessionId: session.id,
    userId,
    ip: device.ip,
    userAgent: device.userAgent ?? null,
  });

  const mfaRequired = await mfaService.isMfaRequired(userId);
  const tenantClaims = await resolveUserTenantClaims(userId, project.id);
  const accessToken = tokenService.createAccessToken({
    sub: userId,
    sessionId: session.id,
    projectId: project.id,
    ...tenantClaims,
    mfaVerified: false,
  });

  return {
    status: "SESSION_ISSUED",
    accessToken,
    refreshToken,
    expiresIn: 900,
    mfaRequired,
  };
}

/* ================= ACCEPT ORG INVITE ================= */

export async function acceptOrgInvite(
  projectId: string,
  userId: string,
  rawToken: string
) {
  const key = `org:invite:${sha256(rawToken)}`;
  const raw = await redis.get(key);
  if (!raw) {
    throw new AppError("INVALID_INVITE", 400);
  }

  let payload: {
    orgId: string;
    projectId: string;
    email: string;
    role: string;
  };
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new AppError("INVALID_INVITE", 400);
  }

  if (payload.projectId !== projectId) {
    throw new AppError("INVALID_INVITE", 400);
  }

  await redis.del(key);

  const membership = await prisma.membership.upsert({
    where: {
      userId_organizationId: {
        userId,
        organizationId: payload.orgId,
      },
    },
    update: { role: payload.role },
    create: {
      userId,
      organizationId: payload.orgId,
      role: payload.role,
    },
  });

  return {
    organizationId: membership.organizationId,
    role: membership.role,
  };
}
