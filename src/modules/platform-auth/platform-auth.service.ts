// src/modules/platform-auth/platform-auth.service.ts

import prisma from "../../config/prisma.js";
import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import { env } from "../../config/env.js";
import { redis } from "../../config/redis.js";
import { passwordService } from "../../services/password.service.js";
import { sha256 } from "../../shared/crypto/hash.js";

const ACCESS_EXPIRES_IN = "15m";
const REFRESH_EXPIRES_IN = "30d";
const REFRESH_BLOCKLIST_TTL_SECONDS = 30 * 24 * 60 * 60;

interface RegisterInput {
  name: string;
  email: string;
  password: string;
}

interface LoginInput {
  email: string;
  password: string;
}

export function createPlatformAccessToken(userId: string) {
  return jwt.sign(
    {
      sub: userId,
      type: "platform",
    },
    env.JWT_ACCESS_SECRET,
    {
      expiresIn: ACCESS_EXPIRES_IN,
    }
  );
}

export function createPlatformRefreshToken(userId: string) {
  return jwt.sign(
    {
      sub: userId,
      type: "platform_refresh",
      jti: crypto.randomUUID(),
    },
    env.JWT_REFRESH_SECRET,
    {
      expiresIn: REFRESH_EXPIRES_IN,
    }
  );
}

/* =========================
   REGISTER
========================= */
export async function registerPlatformUser(input: RegisterInput) {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();

  const existing = await prisma.platformUser.findUnique({
    where: { email },
  });

  if (existing) {
    throw new Error("EMAIL_ALREADY_EXISTS");
  }

  const passwordHash = await passwordService.hash(input.password);

  const user = await prisma.platformUser.create({
    data: {
      name,
      email,
      passwordHash,
    },
  });

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
    },
    accessToken: createPlatformAccessToken(user.id),
    refreshToken: createPlatformRefreshToken(user.id),
  };
}

/* =========================
   LOGIN
========================= */
export async function loginPlatformUser(input: LoginInput) {
  const email = input.email.trim().toLowerCase();

  const user = await prisma.platformUser.findUnique({
    where: { email },
  });

  if (!user) {
    throw new Error("INVALID_CREDENTIALS");
  }

  const valid = await passwordService.verify(
    input.password,
    user.passwordHash
  );

  if (!valid) {
    throw new Error("INVALID_CREDENTIALS");
  }

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
    },
    accessToken: createPlatformAccessToken(user.id),
    refreshToken: createPlatformRefreshToken(user.id),
  };
}

/* =========================
   REFRESH
========================= */
export async function refreshPlatformSession(refreshToken: string) {
  try {
    const payload = jwt.verify(
      refreshToken,
      env.JWT_REFRESH_SECRET
    ) as {
      sub: string;
      type?: string;
    };

    if (payload.type !== "platform_refresh") {
      throw new Error("INVALID_REFRESH_TOKEN");
    }

    const revoked = await redis.get(
      `platform:refresh:revoked:${sha256(refreshToken)}`
    );
    if (revoked) {
      throw new Error("INVALID_REFRESH_TOKEN");
    }

    const user = await prisma.platformUser.findUnique({
      where: { id: payload.sub },
    });

    if (!user) {
      throw new Error("INVALID_REFRESH_TOKEN");
    }

    return {
      accessToken: createPlatformAccessToken(user.id),
    };
  } catch {
    throw new Error("INVALID_REFRESH_TOKEN");
  }
}

/* =========================
   REVOKE REFRESH
========================= */
export async function revokePlatformRefreshToken(refreshToken?: string) {
  if (!refreshToken) return;
  try {
    await redis.set(
      `platform:refresh:revoked:${sha256(refreshToken)}`,
      "1",
      "EX",
      REFRESH_BLOCKLIST_TTL_SECONDS
    );
  } catch {
    // Best-effort revocation if Redis is unavailable during logout
  }
}

/* =========================
   CURRENT PROFILE
========================= */
export async function getPlatformMe(userId: string) {
  const user = await prisma.platformUser.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      createdAt: true,
    },
  });

  if (!user) {
    throw new Error("USER_NOT_FOUND");
  }

  return user;
}

/* =========================
   DELETE PROFILE
========================= */
export async function deletePlatformProfile(userId: string) {
  const user = await prisma.platformUser.findUnique({
    where: { id: userId },
    include: {
      projects: {
        select: { id: true },
      },
    },
  });

  if (!user) {
    throw new Error("USER_NOT_FOUND");
  }

  await prisma.$transaction(async (tx) => {
    const projectIds = user.projects.map((p) => p.id);

    if (projectIds.length > 0) {
      await tx.project.updateMany({
        where: { id: { in: projectIds } },
        data: { deletedAt: new Date() },
      });
    }

    await tx.platformUser.delete({
      where: { id: userId },
    });
  });

  return { success: true };
}
