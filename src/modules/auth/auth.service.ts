// src/modules/auth/auth.service.ts

import prisma from "../../config/prisma.js";
import bcrypt from "bcrypt";
import { tokenService } from "../../services/token.service.js";
import { SessionStatus } from "@prisma/client";
import type { Project } from "@prisma/client";

export async function login(
  project: Project,
  credentials: { identifier: string; password: string },
  device: { ip: string; userAgent?: string }
) {
  // 🔎 Find auth method inside project
  const authMethod = await prisma.authMethod.findFirst({
    where: {
      projectId: project.id,
      identifier: credentials.identifier,
      deletedAt: null,
    },
    include: { user: true },
  });

  if (!authMethod || !authMethod.secretHash) {
    throw new Error("INVALID_CREDENTIALS");
  }

  const isValid = await bcrypt.compare(
    credentials.password,
    authMethod.secretHash
  );

  if (!isValid) {
    throw new Error("INVALID_CREDENTIALS");
  }

  // ✅ Create session
  const session = await prisma.session.create({
    data: {
      userId: authMethod.userId,
      projectId: project.id,
      status: SessionStatus.ACTIVE,
      ipAddress: device.ip ?? null,
      userAgent: device.userAgent ?? null,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    },
  });

  // ✅ Access token (MATCHES YOUR TOKEN PAYLOAD)
  const accessToken = tokenService.createAccessToken({
    sub: authMethod.userId,          // 🔥 IMPORTANT: sub, not userId
    sessionId: session.id,
    projectId: project.id,
    mfaVerified: false,
  });

  // ✅ Refresh token (matches your implementation)
  const refreshToken = tokenService.createRefreshToken(session.id);

  return {
    status: "SESSION_ISSUED",
    accessToken,
    refreshToken,
  };
}