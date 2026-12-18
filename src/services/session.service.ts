// src/services/session.service.ts
import prisma from "../config/prisma.js";
import { redis } from "../config/redis.js";
import { sha256 } from "../shared/crypto/hash.js";
import { timingSafeEqual } from "../shared/crypto/compare.js";
import { addDays } from "date-fns";
import { SessionStatus } from "@prisma/client";

const REFRESH_KEY_PREFIX = "session:refresh:";
const MFA_VERIFIED_KEY_PREFIX = "session:mfa:";
const DEFAULT_MFA_TTL_SECONDS = 30 * 24 * 60 * 60;

export const sessionService = {
  async create(params: {
    userId: string;
    projectId: string;
    ipAddress?: string;
    userAgent?: string;
    ttlDays: number;
  }) {
    return prisma.session.create({
      data: {
        userId: params.userId,
        projectId: params.projectId,
        status: SessionStatus.ACTIVE,
        expiresAt: addDays(new Date(), params.ttlDays),
        ...(params.ipAddress ? { ipAddress: params.ipAddress } : {}),
        ...(params.userAgent ? { userAgent: params.userAgent } : {}),
      },
    });
  },

  async storeRefreshToken(
    sessionId: string,
    refreshToken: string,
    ttlSeconds: number
  ) {
    await redis.set(
      `${REFRESH_KEY_PREFIX}${sessionId}`,
      sha256(refreshToken),
      "EX",
      ttlSeconds
    );
  },

  async verifyRefreshToken(
    sessionId: string,
    refreshToken: string
  ): Promise<boolean> {
    const storedHash = await redis.get(`${REFRESH_KEY_PREFIX}${sessionId}`);
    if (!storedHash) return false;
    return timingSafeEqual(sha256(refreshToken), storedHash);
  },

  async revoke(sessionId: string, projectId: string) {
    await prisma.session.updateMany({
      where: { id: sessionId, projectId },
      data: { status: SessionStatus.REVOKED },
    });
    await redis.del(
      `${REFRESH_KEY_PREFIX}${sessionId}`,
      `${MFA_VERIFIED_KEY_PREFIX}${sessionId}`
    );
  },

  async markMfaVerified(
    sessionId: string,
    ttlSeconds = DEFAULT_MFA_TTL_SECONDS
  ) {
    await redis.set(
      `${MFA_VERIFIED_KEY_PREFIX}${sessionId}`,
      "1",
      "EX",
      ttlSeconds
    );
  },

  async isMfaVerified(sessionId: string): Promise<boolean> {
    const val = await redis.get(`${MFA_VERIFIED_KEY_PREFIX}${sessionId}`);
    return val === "1";
  },

  async revokeAll(userId: string, projectId: string) {
    const activeSessions = await prisma.session.findMany({
      where: {
        userId,
        projectId,
        status: SessionStatus.ACTIVE,
      },
      select: { id: true },
    });

    await prisma.session.updateMany({
      where: {
        userId,
        projectId,
        status: SessionStatus.ACTIVE,
      },
      data: { status: SessionStatus.REVOKED },
    });

    if (activeSessions.length > 0) {
      await redis.del(
        ...activeSessions.map((s) => `${REFRESH_KEY_PREFIX}${s.id}`)
      );
    }
  },

  async getActive(sessionId: string, projectId: string) {
    return prisma.session.findFirst({
      where: {
        id: sessionId,
        projectId,
        status: SessionStatus.ACTIVE,
        expiresAt: { gt: new Date() },
        user: { deletedAt: null },
      },
      include: {
        user: true,
      },
    });
  },
};
