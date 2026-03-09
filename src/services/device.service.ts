// src/services/device.service.ts
import prisma from "../config/prisma.js";

export const deviceService = {
  async list(userId: string, projectId: string) {
    return prisma.session.findMany({
      where: {
        userId,
        projectId,
        status: "ACTIVE",
      },
      select: {
        id: true,
        ipAddress: true,
        userAgent: true,
        createdAt: true,
        expiresAt: true,
      },
      orderBy: { createdAt: "desc" },
    });
  },

  async revokeSession(
    sessionId: string,
    userId: string,
    projectId: string
  ) {
    return prisma.session.updateMany({
      where: {
        id: sessionId,
        userId,
        projectId,
      },
      data: {
        status: "REVOKED",
      },
    });
  },

  async revokeAll(userId: string, projectId: string) {
    return prisma.session.updateMany({
      where: {
        userId,
        projectId,
        status: "ACTIVE",
      },
      data: {
        status: "REVOKED",
      },
    });
  },
};